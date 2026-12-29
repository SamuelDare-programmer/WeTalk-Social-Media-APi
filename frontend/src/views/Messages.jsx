"use client";
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    AlertCircle,
    ArrowLeft,
    Edit,
    Image as ImageIcon,
    Info,
    Loader2,
    MessageSquare,
    RotateCcw,
    Search,
    Send,
    Trash2,
    X,
} from 'lucide-react';
import axios from '../api/axios';
import { getWsUrl } from '../api/config';
import { useAuth } from '../context/AuthContext';
import { useRouter, useSearchParams } from 'next/navigation';
import UserAvatar from '../components/UserAvatar';
import Dialog from '../components/ui/Dialog';
import SEO from '../components/SEO';
import { useToast } from '../components/ui/ToastProvider';
import { getId, safeFormatDistanceToNow } from '../utils/ids';
import { extractApiError } from '../utils/errors';

const ALLOWED_IMAGE_TYPES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
]);
const MAX_IMAGE_BYTES = 30 * 1024 * 1024;

function getDateKey(value) {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function formatDateSeparator(value) {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startMsg = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const diffDays = Math.floor((startToday.getTime() - startMsg.getTime()) / 86400000);
    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Yesterday';
    return d.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
    });
}

function mapConversation(c, currentUserId) {
    const participants = Array.isArray(c?.participants) ? c.participants : [];
    const others = participants.filter((p) => {
        const pid = String(p?.user_id || getId(p));
        return !currentUserId || pid !== currentUserId;
    });
    const primaryOther = others[0] || participants[0] || {};
    const name = c?.group_name || primaryOther.username || others.map((p) => p.username).filter(Boolean).join(', ') || 'Conversation';
    return {
        id: getId(c),
        name,
        username: !c?.is_group ? primaryOther.username || '' : '',
        avatar: primaryOther.avatar_url || null,
        lastMessage: c?.last_message || '',
        lastMessageAt: c?.last_message_at || null,
        time: c?.last_message_at
            ? safeFormatDistanceToNow(c.last_message_at, { addSuffix: false }, '')
            : '',
        unread: Number(c?.unread_count ?? 0) > 0,
        isGroup: Boolean(c?.is_group),
    };
}

const Messages = () => {
    const { user } = useAuth();
    const currentUserId = getId(user);
    const toast = useToast();
    const router = useRouter();
    const searchParams = useSearchParams();

    const [chats, setChats] = useState([]);
    const [selectedChat, setSelectedChat] = useState(null);
    const [messages, setMessages] = useState([]);
    const [newMessage, setNewMessage] = useState('');
    const [loadingChats, setLoadingChats] = useState(true);
    const [chatsError, setChatsError] = useState('');
    const [loadingMessages, setLoadingMessages] = useState(false);
    const [messagesError, setMessagesError] = useState('');
    const [searchChatQuery, setSearchChatQuery] = useState('');

    // Attachment state
    const [attachmentFile, setAttachmentFile] = useState(null);
    const [attachmentPreview, setAttachmentPreview] = useState(null);
    const [uploadingAttachment, setUploadingAttachment] = useState(false);
    const fileInputRef = useRef(null);
    const attachmentPreviewRef = useRef(null);
    const textareaRef = useRef(null);

    // Modals
    const [isNewChatOpen, setIsNewChatOpen] = useState(false);
    const [userSearchQuery, setUserSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [isSearchingUsers, setIsSearchingUsers] = useState(false);
    const [chatToDelete, setChatToDelete] = useState(null);
    const [deletingChat, setDeletingChat] = useState(false);

    const messagesEndRef = useRef(null);
    const selectedChatRef = useRef(null);
    const currentUserIdRef = useRef(currentUserId);
    const wsRef = useRef(null);
    const reconnectTimerRef = useRef(null);
    const reconnectAttemptsRef = useRef(0);

    useEffect(() => {
        selectedChatRef.current = selectedChat;
    }, [selectedChat]);

    useEffect(() => {
        currentUserIdRef.current = currentUserId;
    }, [currentUserId]);

    useEffect(() => {
        return () => {
            if (attachmentPreviewRef.current) {
                URL.revokeObjectURL(attachmentPreviewRef.current);
                attachmentPreviewRef.current = null;
            }
        };
    }, []);

    const scrollToBottom = useCallback(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, []);

    useEffect(() => {
        scrollToBottom();
    }, [messages.length, scrollToBottom]);

    const markConversationRead = useCallback(async (chatId) => {
        if (!chatId) return;
        setChats((prev) =>
            prev.map((c) => (c.id === chatId ? { ...c, unread: false } : c))
        );
        try {
            await axios.post(`/conversations/${chatId}/read`);
        } catch {
            // Silently ignore if backend read-receipt endpoint returns non-2xx
        }
    }, []);

    // Single WebSocket connection per user session using ws-ticket
    useEffect(() => {
        if (!currentUserId || typeof window === 'undefined') return undefined;
        let cancelled = false;

        const connect = async () => {
            if (cancelled) return;
            try {
                const ticketRes = await axios.post('/auth/users/ws-ticket');
                const ticket = ticketRes.data?.ticket;
                if (!ticket || cancelled) return;

                const socket = new WebSocket(getWsUrl('/conversations/ws', ticket));
                wsRef.current = socket;

                socket.onopen = () => {
                    reconnectAttemptsRef.current = 0;
                };

                socket.onmessage = (event) => {
                    try {
                        const data = JSON.parse(event.data);
                        if (!data || typeof data !== 'object') return;

                        if (data.type === 'new_message') {
                            const convId = String(data.conversation_id || '');
                            const serverMsgId = String(data.message_id || data.id || data._id || '');
                            const senderId = String(data.sender_id || '');
                            const isMe = senderId === currentUserIdRef.current;
                            const activeChat = selectedChatRef.current;
                            const isOpenChat = Boolean(activeChat && activeChat.id === convId);

                            const incomingMsg = {
                                id: serverMsgId || `ws-${Date.now()}-${Math.random()}`,
                                conversation_id: convId,
                                sender_id: senderId,
                                content: data.content ?? '',
                                media_url: data.media_url || null,
                                created_at: data.created_at || new Date().toISOString(),
                                is_me: isMe,
                                status: 'sent',
                            };

                            if (isOpenChat) {
                                setMessages((prev) => {
                                    // Avoid duplicate server message IDs
                                    if (serverMsgId && prev.some((m) => getId(m) === serverMsgId)) {
                                        return prev;
                                    }
                                    // Reconcile optimistic pending message if matching self message
                                    if (isMe) {
                                        const pendingIdx = prev.findIndex(
                                            (m) =>
                                                m.is_me &&
                                                (m.status === 'sending' || m.status === 'sent') &&
                                                String(getId(m)).startsWith('temp-') &&
                                                (m.content || '') === (incomingMsg.content || '')
                                        );
                                        if (pendingIdx > -1) {
                                            const copy = [...prev];
                                            copy[pendingIdx] = incomingMsg;
                                            return copy;
                                        }
                                    }
                                    return [...prev, incomingMsg];
                                });

                                if (!isMe) {
                                    markConversationRead(convId);
                                }
                            }

                            setChats((prevChats) => {
                                const idx = prevChats.findIndex((c) => c.id === convId);
                                const previewText =
                                    data.content || (data.media_url ? 'Sent an image' : '');
                                const timeLabel = data.created_at
                                    ? safeFormatDistanceToNow(
                                          data.created_at,
                                          { addSuffix: false },
                                          'Just now'
                                      )
                                    : 'Just now';

                                if (idx > -1) {
                                    const updated = {
                                        ...prevChats[idx],
                                        lastMessage: previewText,
                                        lastMessageAt: data.created_at || new Date().toISOString(),
                                        time: timeLabel,
                                        unread: !isOpenChat && !isMe,
                                    };
                                    const next = [...prevChats];
                                    next.splice(idx, 1);
                                    next.unshift(updated);
                                    return next;
                                }
                                return prevChats;
                            });
                        } else if (data.type === 'message_deleted') {
                            const activeChat = selectedChatRef.current;
                            if (activeChat && String(data.conversation_id) === activeChat.id) {
                                const deletedId = String(data.message_id || '');
                                setMessages((prev) => prev.filter((m) => getId(m) !== deletedId));
                            }
                        }
                    } catch {
                        // Ignore malformed WS payloads
                    }
                };

                socket.onclose = () => {
                    if (cancelled) return;
                    const delay = Math.min(30000, 1000 * 2 ** reconnectAttemptsRef.current);
                    reconnectAttemptsRef.current += 1;
                    reconnectTimerRef.current = setTimeout(connect, delay);
                };

                socket.onerror = () => {
                    socket.close();
                };
            } catch {
                if (cancelled) return;
                const delay = Math.min(30000, 1000 * 2 ** reconnectAttemptsRef.current);
                reconnectAttemptsRef.current += 1;
                reconnectTimerRef.current = setTimeout(connect, delay);
            }
        };

        connect();

        return () => {
            cancelled = true;
            if (reconnectTimerRef.current) {
                clearTimeout(reconnectTimerRef.current);
                reconnectTimerRef.current = null;
            }
            if (wsRef.current) {
                wsRef.current.onclose = null;
                wsRef.current.close();
                wsRef.current = null;
            }
        };
    }, [currentUserId, markConversationRead]);

    // Fetch inbox
    const fetchInbox = useCallback(async () => {
        setLoadingChats(true);
        setChatsError('');
        try {
            const res = await axios.get('/conversations/');
            const list = Array.isArray(res.data) ? res.data : [];
            setChats(list.map((c) => mapConversation(c, currentUserId)));
        } catch (err) {
            const msg = extractApiError(err, 'Failed to load conversations.');
            setChatsError(msg);
        } finally {
            setLoadingChats(false);
        }
    }, [currentUserId]);

    useEffect(() => {
        fetchInbox();
    }, [fetchInbox]);

    // Deep link ?chatId=
    useEffect(() => {
        const openChatId = searchParams?.get('chatId');
        if (openChatId && chats.length > 0 && !selectedChat) {
            const found = chats.find((c) => c.id === openChatId);
            if (found) {
                setSelectedChat(found);
            }
        }
    }, [chats, searchParams, selectedChat]);

    // Fetch messages when chat selected & mark read
    const fetchMessages = useCallback(
        async (chatId) => {
            if (!chatId) return;
            setLoadingMessages(true);
            setMessagesError('');
            try {
                const res = await axios.get(`/conversations/${chatId}/messages`);
                const list = Array.isArray(res.data) ? res.data : [];
                setMessages(
                    list.map((m) => ({
                        ...m,
                        id: getId(m),
                        is_me:
                            typeof m.is_me === 'boolean'
                                ? m.is_me
                                : String(m.sender_id) === currentUserId,
                        status: 'sent',
                    }))
                );
                markConversationRead(chatId);
            } catch (err) {
                setMessagesError(extractApiError(err, 'Failed to load messages.'));
            } finally {
                setLoadingMessages(false);
            }
        },
        [currentUserId, markConversationRead]
    );

    useEffect(() => {
        if (selectedChat?.id) {
            fetchMessages(selectedChat.id);
        }
    }, [selectedChat?.id, fetchMessages]);

    const clearAttachment = () => {
        if (attachmentPreviewRef.current) {
            URL.revokeObjectURL(attachmentPreviewRef.current);
            attachmentPreviewRef.current = null;
        }
        setAttachmentFile(null);
        setAttachmentPreview(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
    };

    const handleAttachmentChange = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
            toast.error('Only JPG, PNG, WebP, or GIF images are supported.');
            e.target.value = '';
            return;
        }
        if (file.size > MAX_IMAGE_BYTES) {
            toast.error('Image must be 30MB or smaller.');
            e.target.value = '';
            return;
        }
        if (attachmentPreviewRef.current) {
            URL.revokeObjectURL(attachmentPreviewRef.current);
        }
        const url = URL.createObjectURL(file);
        attachmentPreviewRef.current = url;
        setAttachmentFile(file);
        setAttachmentPreview(url);
    };

    const transmitMessage = async ({ chatId, tempId, content, mediaId, previewUrl }) => {
        try {
            const body = {};
            if (content) body.content = content;
            if (mediaId) body.media_id = mediaId;

            const res = await axios.post(`/conversations/${chatId}/messages`, body);
            const serverMsg = res.data;
            const serverId = getId(serverMsg);

            setMessages((prev) =>
                prev.map((m) => {
                    if (getId(m) !== tempId) return m;
                    if (serverId) {
                        return {
                            ...serverMsg,
                            id: serverId,
                            media_url: serverMsg.media_url || previewUrl || null,
                            is_me: true,
                            status: 'sent',
                        };
                    }
                    return { ...m, status: 'sent' };
                })
            );

            const previewText = content || (mediaId ? 'Sent an image' : '');
            const createdAt = serverMsg?.created_at || new Date().toISOString();
            setChats((prev) => {
                const idx = prev.findIndex((c) => c.id === chatId);
                if (idx === -1) return prev;
                const updated = {
                    ...prev[idx],
                    lastMessage: previewText,
                    lastMessageAt: createdAt,
                    time: 'Just now',
                    unread: false,
                };
                const next = [...prev];
                next.splice(idx, 1);
                next.unshift(updated);
                return next;
            });
        } catch (err) {
            setMessages((prev) =>
                prev.map((m) =>
                    getId(m) === tempId ? { ...m, status: 'failed' } : m
                )
            );
            toast.error(extractApiError(err, 'Failed to send message.'));
        }
    };

    const handleSendMessage = async (e) => {
        e?.preventDefault();
        const trimmed = newMessage.trim();
        if ((!trimmed && !attachmentFile) || !selectedChat || uploadingAttachment) return;

        const chatId = selectedChat.id;
        const fileToUpload = attachmentFile;
        const localPreview = attachmentPreview;
        const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

        const optimisticMsg = {
            id: tempId,
            conversation_id: chatId,
            sender_id: currentUserId,
            content: trimmed,
            media_url: localPreview || null,
            media_id: null,
            _file: fileToUpload || null,
            created_at: new Date().toISOString(),
            is_me: true,
            status: 'sending',
        };

        setMessages((prev) => [...prev, optimisticMsg]);
        setNewMessage('');
        if (textareaRef.current) {
            textareaRef.current.style.height = 'auto';
        }
        // Detach preview ref ownership so cleanup doesn't revoke while displayed in optimistic bubble
        attachmentPreviewRef.current = null;
        setAttachmentFile(null);
        setAttachmentPreview(null);
        if (fileInputRef.current) fileInputRef.current.value = '';

        let uploadedMediaId = null;
        if (fileToUpload) {
            setUploadingAttachment(true);
            try {
                const formData = new FormData();
                formData.append('file', fileToUpload);
                const uploadRes = await axios.post('/posts/upload/image', formData, {
                    headers: { 'Content-Type': 'multipart/form-data' },
                });
                uploadedMediaId = uploadRes.data?.media_id || null;
                if (!uploadedMediaId) {
                    throw new Error('Upload response missing media_id');
                }
                setMessages((prev) =>
                    prev.map((m) =>
                        getId(m) === tempId ? { ...m, media_id: uploadedMediaId, _file: null } : m
                    )
                );
            } catch (err) {
                setMessages((prev) =>
                    prev.map((m) =>
                        getId(m) === tempId ? { ...m, status: 'failed' } : m
                    )
                );
                toast.error(extractApiError(err, 'Failed to upload image attachment.'));
                return;
            } finally {
                setUploadingAttachment(false);
            }
        }

        await transmitMessage({
            chatId,
            tempId,
            content: trimmed,
            mediaId: uploadedMediaId,
            previewUrl: localPreview,
        });
    };

    const handleRetryMessage = async (msg) => {
        if (!selectedChat) return;
        const tempId = getId(msg);
        setMessages((prev) =>
            prev.map((m) => (getId(m) === tempId ? { ...m, status: 'sending' } : m))
        );

        let mediaId = msg.media_id || null;
        if (!mediaId && msg._file) {
            try {
                const formData = new FormData();
                formData.append('file', msg._file);
                const uploadRes = await axios.post('/posts/upload/image', formData, {
                    headers: { 'Content-Type': 'multipart/form-data' },
                });
                mediaId = uploadRes.data?.media_id || null;
                if (!mediaId) {
                    throw new Error('Upload response missing media_id');
                }
                setMessages((prev) =>
                    prev.map((m) =>
                        getId(m) === tempId ? { ...m, media_id: mediaId, _file: null } : m
                    )
                );
            } catch (err) {
                setMessages((prev) =>
                    prev.map((m) =>
                        getId(m) === tempId ? { ...m, status: 'failed' } : m
                    )
                );
                toast.error(extractApiError(err, 'Failed to upload image attachment.'));
                return;
            }
        }

        await transmitMessage({
            chatId: selectedChat.id,
            tempId,
            content: msg.content || '',
            mediaId,
            previewUrl: msg.media_url || null,
        });
    };

    const handleTextareaKeyDown = (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSendMessage();
        }
    };

    const handleTextareaChange = (e) => {
        setNewMessage(e.target.value);
        const el = e.target;
        el.style.height = 'auto';
        el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
    };

    // Debounced user discovery search (250ms)
    useEffect(() => {
        if (!isNewChatOpen) return undefined;
        const query = userSearchQuery.trim();
        if (query.length < 2) {
            setSearchResults([]);
            setIsSearchingUsers(false);
            return undefined;
        }

        const timer = setTimeout(async () => {
            setIsSearchingUsers(true);
            try {
                const res = await axios.get('/discovery/search', {
                    params: { q: query, type: 'user' },
                });
                const list = Array.isArray(res.data) ? res.data : res.data?.items || [];
                setSearchResults(
                    list.filter((u) => getId(u) && getId(u) !== currentUserId)
                );
            } catch {
                setSearchResults([]);
            } finally {
                setIsSearchingUsers(false);
            }
        }, 250);

        return () => clearTimeout(timer);
    }, [userSearchQuery, isNewChatOpen, currentUserId]);

    const startNewChat = async (targetUser) => {
        const targetId = getId(targetUser);
        if (!targetId || targetId === currentUserId) return;

        try {
            const res = await axios.post('/conversations/', {
                participant_ids: [targetId],
            });
            const mapped = mapConversation(res.data, currentUserId);
            if (!mapped.avatar && targetUser.avatar_url) {
                mapped.avatar = targetUser.avatar_url;
            }
            if (!mapped.username && targetUser.username) {
                mapped.username = targetUser.username;
                mapped.name = targetUser.username;
            }

            setChats((prev) => {
                const existing = prev.find((c) => c.id === mapped.id);
                return existing ? prev : [mapped, ...prev];
            });
            setSelectedChat(mapped);
            setIsNewChatOpen(false);
            setUserSearchQuery('');
            setSearchResults([]);
        } catch (err) {
            toast.error(extractApiError(err, 'Failed to start conversation.'));
        }
    };

    const confirmDeleteChat = async () => {
        if (!chatToDelete || deletingChat) return;
        setDeletingChat(true);
        try {
            await axios.delete(`/conversations/${chatToDelete}`);
            setChats((prev) => prev.filter((c) => c.id !== chatToDelete));
            if (selectedChat?.id === chatToDelete) {
                setSelectedChat(null);
                setMessages([]);
            }
            toast.info('Conversation deleted.');
        } catch (err) {
            toast.error(extractApiError(err, 'Failed to delete conversation.'));
        } finally {
            setDeletingChat(false);
            setChatToDelete(null);
        }
    };

    const handleDeleteMessage = async (msg) => {
        if (!selectedChat) return;
        const messageId = getId(msg);
        if (String(messageId).startsWith('temp-')) {
            setMessages((prev) => prev.filter((m) => getId(m) !== messageId));
            return;
        }
        try {
            await axios.delete(`/conversations/${selectedChat.id}/messages/${messageId}`);
            setMessages((prev) => prev.filter((m) => getId(m) !== messageId));
        } catch (err) {
            toast.error(extractApiError(err, 'Failed to delete message.'));
        }
    };

    const filteredChats = useMemo(() => {
        const q = searchChatQuery.trim().toLowerCase();
        if (!q) return chats;
        return chats.filter((chat) => chat.name.toLowerCase().includes(q));
    }, [chats, searchChatQuery]);

    return (
        <>
            <SEO title="Messages" description="Send private messages and photos on Aura." />

            <div className="w-full h-[calc(100dvh-8rem)] lg:fixed lg:top-0 lg:left-[88px] lg:right-0 lg:bottom-0 lg:h-auto lg:z-30 bg-bg-base overflow-hidden">
                <div className="flex w-full h-full min-w-0 overflow-hidden">
                    {/* Inbox Sidebar */}
                    <div
                        className={`w-full lg:w-[340px] lg:shrink-0 min-w-0 flex flex-col border-r border-border-default bg-bg-surface ${
                            selectedChat ? 'hidden lg:flex' : 'flex'
                        }`}
                    >
                        <div className="px-5 py-4 flex items-center justify-between border-b border-border-default/60 shrink-0">
                            <h1 className="text-xl font-display font-bold text-text-primary">
                                Messages
                            </h1>
                            <button
                                type="button"
                                onClick={() => setIsNewChatOpen(true)}
                                aria-label="Start new conversation"
                                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full hover:bg-bg-muted text-text-primary transition-colors"
                            >
                                <Edit className="size-5" aria-hidden="true" />
                            </button>
                        </div>

                        <div className="p-4 shrink-0">
                            <div className="relative">
                                <Search
                                    className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-text-tertiary pointer-events-none"
                                    aria-hidden="true"
                                />
                                <input
                                    type="search"
                                    aria-label="Search conversations"
                                    value={searchChatQuery}
                                    onChange={(e) => setSearchChatQuery(e.target.value)}
                                    placeholder="Search chats..."
                                    className="w-full min-h-[42px] pl-10 pr-4 py-2 bg-bg-muted rounded-xl border border-transparent focus:border-border-ui outline-none text-sm text-text-primary placeholder:text-text-tertiary transition-colors"
                                />
                            </div>
                        </div>

                        <div className="flex-1 overflow-y-auto px-2 pb-4 custom-scrollbar min-h-0">
                            {loadingChats ? (
                                <div className="flex justify-center py-12">
                                    <Loader2 className="size-6 animate-spin text-brand-primary" aria-label="Loading conversations" />
                                </div>
                            ) : chatsError ? (
                                <div className="p-4 text-center space-y-3">
                                    <p className="text-sm text-red-700 dark:text-red-300">{chatsError}</p>
                                    <button
                                        type="button"
                                        onClick={fetchInbox}
                                        className="min-h-[40px] px-4 py-1.5 rounded-xl bg-brand-primary text-on-brand text-xs font-bold"
                                    >
                                        Retry
                                    </button>
                                </div>
                            ) : filteredChats.length === 0 ? (
                                <div className="py-12 px-4 text-center text-sm text-text-secondary">
                                    No conversations yet.
                                </div>
                            ) : (
                                filteredChats.map((chat) => {
                                    const active = selectedChat?.id === chat.id;
                                    return (
                                        <div
                                            key={chat.id}
                                            className={`flex items-center gap-2 rounded-2xl mb-1 pr-1 transition-colors ${
                                                active
                                                    ? 'bg-brand-tint/30 text-text-primary'
                                                    : 'hover:bg-bg-muted text-text-primary'
                                            }`}
                                        >
                                            <button
                                                type="button"
                                                onClick={() => setSelectedChat(chat)}
                                                className="flex-1 min-w-0 flex items-center gap-3 p-3 text-left"
                                            >
                                                <div className="relative shrink-0">
                                                    <UserAvatar
                                                        src={chat.avatar}
                                                        name={chat.name}
                                                        alt={chat.name}
                                                        size={44}
                                                        className="border border-border-default"
                                                    />
                                                    {chat.unread && (
                                                        <span
                                                            aria-label="Unread messages"
                                                            className="absolute -top-0.5 -right-0.5 size-3 bg-brand-primary rounded-full border-2 border-bg-surface"
                                                        />
                                                    )}
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span
                                                            className={`text-sm truncate ${
                                                                chat.unread ? 'font-bold text-text-primary' : 'font-semibold text-text-primary'
                                                            }`}
                                                        >
                                                            {chat.name}
                                                        </span>
                                                        <span className="text-[10px] text-text-tertiary shrink-0">
                                                            {chat.time}
                                                        </span>
                                                    </div>
                                                    <p className="text-xs text-text-secondary truncate mt-0.5">
                                                        {chat.lastMessage || 'No messages yet'}
                                                    </p>
                                                </div>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setChatToDelete(chat.id)}
                                                aria-label={`Delete conversation with ${chat.name}`}
                                                className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full text-text-tertiary hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40 dark:hover:text-red-300 transition-colors"
                                            >
                                                <Trash2 className="size-4" aria-hidden="true" />
                                            </button>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>

                    {/* Active Thread */}
                    <div
                        className={`flex-1 min-w-0 flex flex-col bg-bg-base overflow-hidden ${
                            !selectedChat ? 'hidden lg:flex' : 'flex'
                        }`}
                    >
                        {selectedChat ? (
                            <>
                                {/* Thread Header */}
                                <div className="px-4 py-3 border-b border-border-default flex items-center justify-between gap-3 bg-bg-surface shrink-0 min-w-0">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <button
                                            type="button"
                                            onClick={() => setSelectedChat(null)}
                                            aria-label="Back to conversations"
                                            className="lg:hidden inline-flex min-h-[44px] min-w-[44px] items-center justify-center -ml-2 rounded-full text-text-secondary hover:bg-bg-muted"
                                        >
                                            <ArrowLeft className="size-5" aria-hidden="true" />
                                        </button>
                                        <UserAvatar
                                            src={selectedChat.avatar}
                                            name={selectedChat.name}
                                            alt={selectedChat.name}
                                            size={40}
                                            className="border border-border-default"
                                        />
                                        <div className="min-w-0">
                                            <p className="text-sm font-display font-bold text-text-primary truncate">
                                                {selectedChat.name}
                                            </p>
                                            {selectedChat.username && (
                                                <p className="text-xs text-text-secondary truncate">
                                                    @{selectedChat.username}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                        {!selectedChat.isGroup && selectedChat.username && (
                                            <button
                                                type="button"
                                                onClick={() => router.push(`/profile/${selectedChat.username}`)}
                                                aria-label={`View @${selectedChat.username}'s profile`}
                                                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center hover:bg-bg-muted rounded-full text-text-secondary hover:text-text-primary transition-colors"
                                            >
                                                <Info className="size-5" aria-hidden="true" />
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => setChatToDelete(selectedChat.id)}
                                            aria-label="Delete conversation"
                                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40 dark:hover:text-red-300 rounded-full text-text-secondary transition-colors"
                                        >
                                            <Trash2 className="size-5" aria-hidden="true" />
                                        </button>
                                    </div>
                                </div>

                                {/* Messages List */}
                                <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4 custom-scrollbar min-h-0">
                                    {loadingMessages ? (
                                        <div className="flex justify-center py-12">
                                            <Loader2 className="size-7 animate-spin text-brand-primary" aria-label="Loading messages" />
                                        </div>
                                    ) : messagesError ? (
                                        <div className="py-12 text-center space-y-3">
                                            <AlertCircle className="size-8 mx-auto text-red-600" aria-hidden="true" />
                                            <p className="text-sm text-text-secondary">{messagesError}</p>
                                            <button
                                                type="button"
                                                onClick={() => fetchMessages(selectedChat.id)}
                                                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-brand-primary text-on-brand text-xs font-bold"
                                            >
                                                Retry
                                            </button>
                                        </div>
                                    ) : messages.length === 0 ? (
                                        <div className="py-16 text-center text-sm text-text-secondary">
                                            Say hello to start the conversation!
                                        </div>
                                    ) : (
                                        messages.map((msg, idx) => {
                                            const msgId = getId(msg) || `idx-${idx}`;
                                            const currentDateKey = getDateKey(msg.created_at);
                                            const prevDateKey = idx > 0 ? getDateKey(messages[idx - 1].created_at) : '';
                                            const showDateSep = currentDateKey && currentDateKey !== prevDateKey;

                                            return (
                                                <React.Fragment key={msgId}>
                                                    {showDateSep && (
                                                        <div className="flex justify-center my-2">
                                                            <span className="px-3 py-1 bg-bg-muted rounded-full text-[11px] font-semibold text-text-secondary">
                                                                {formatDateSeparator(msg.created_at)}
                                                            </span>
                                                        </div>
                                                    )}
                                                    <div
                                                        className={`flex gap-2.5 max-w-[85%] sm:max-w-[75%] group ${
                                                            msg.is_me ? 'ml-auto flex-row-reverse' : ''
                                                        }`}
                                                    >
                                                        {!msg.is_me && (
                                                            <UserAvatar
                                                                src={selectedChat.avatar}
                                                                name={selectedChat.name}
                                                                alt={selectedChat.name}
                                                                size={32}
                                                                className="self-end border border-border-default"
                                                            />
                                                        )}
                                                        <div className={`flex flex-col min-w-0 ${msg.is_me ? 'items-end' : 'items-start'}`}>
                                                            <div
                                                                className={`rounded-2xl text-sm break-words whitespace-pre-wrap overflow-hidden ${
                                                                    msg.is_me
                                                                        ? 'bg-brand-primary text-on-brand rounded-br-sm'
                                                                        : 'bg-bg-surface border border-border-default text-text-primary rounded-bl-sm'
                                                                }`}
                                                            >
                                                                {msg.media_url && (
                                                                    <img
                                                                        src={msg.media_url}
                                                                        alt="Shared attachment"
                                                                        loading="lazy"
                                                                        className="max-w-full max-h-72 object-cover block"
                                                                    />
                                                                )}
                                                                {msg.content && (
                                                                    <p className="px-4 py-2.5 leading-relaxed">
                                                                        {msg.content}
                                                                    </p>
                                                                )}
                                                            </div>
                                                            <div className="flex items-center gap-2 mt-1 px-1 text-[11px] text-text-tertiary">
                                                                {msg.status === 'sending' ? (
                                                                    <span>Sending…</span>
                                                                ) : msg.status === 'failed' ? (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleRetryMessage(msg)}
                                                                        className="inline-flex items-center gap-1 text-red-700 dark:text-red-300 font-semibold hover:underline"
                                                                    >
                                                                        <RotateCcw className="size-3" aria-hidden="true" />
                                                                        Failed — Retry
                                                                    </button>
                                                                ) : (
                                                                    <span>
                                                                        {safeFormatDistanceToNow(msg.created_at)}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>
                                                        {msg.is_me && msg.status !== 'sending' && (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleDeleteMessage(msg)}
                                                                aria-label="Delete message"
                                                                className="self-center inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full text-text-tertiary hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40 dark:hover:text-red-300 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity"
                                                            >
                                                                <Trash2 className="size-4" aria-hidden="true" />
                                                            </button>
                                                        )}
                                                    </div>
                                                </React.Fragment>
                                            );
                                        })
                                    )}
                                    <div ref={messagesEndRef} />
                                </div>

                                {/* Composer */}
                                <div className="p-3 sm:p-4 border-t border-border-default bg-bg-surface shrink-0">
                                    {attachmentPreview && (
                                        <div className="mb-2.5 flex items-center gap-2">
                                            <div className="relative inline-block">
                                                <img
                                                    src={attachmentPreview}
                                                    alt="Attachment preview"
                                                    className="size-16 rounded-xl object-cover border border-border-default"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={clearAttachment}
                                                    aria-label="Remove attachment"
                                                    className="absolute -top-2 -right-2 size-6 rounded-full bg-bg-surface border border-border-default text-text-primary flex items-center justify-center shadow-sm hover:bg-bg-muted"
                                                >
                                                    <X className="size-3.5" aria-hidden="true" />
                                                </button>
                                            </div>
                                        </div>
                                    )}

                                    <form
                                        onSubmit={handleSendMessage}
                                        className="flex items-end gap-2 p-2 bg-bg-base rounded-2xl border border-border-ui focus-within:ring-2 focus-within:ring-brand-primary transition-all"
                                    >
                                        <input
                                            ref={fileInputRef}
                                            type="file"
                                            accept="image/jpeg,image/png,image/webp,image/gif"
                                            onChange={handleAttachmentChange}
                                            className="sr-only"
                                            id="message-image-input"
                                        />
                                        <label
                                            htmlFor="message-image-input"
                                            aria-label="Attach image"
                                            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-text-secondary hover:bg-bg-muted hover:text-brand-primary cursor-pointer transition-colors"
                                        >
                                            <ImageIcon className="size-5" aria-hidden="true" />
                                        </label>

                                        <textarea
                                            ref={textareaRef}
                                            rows={1}
                                            aria-label="Message"
                                            value={newMessage}
                                            onChange={handleTextareaChange}
                                            onKeyDown={handleTextareaKeyDown}
                                            placeholder="Write a message..."
                                            className="flex-1 min-w-0 max-h-[120px] py-2.5 bg-transparent border-none outline-none text-sm text-text-primary placeholder:text-text-tertiary resize-none leading-snug"
                                        />

                                        <button
                                            type="submit"
                                            disabled={(!newMessage.trim() && !attachmentFile) || uploadingAttachment}
                                            aria-label="Send message"
                                            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center bg-brand-primary hover:bg-primary-hover text-on-brand rounded-xl shadow-sm transition-colors disabled:opacity-50"
                                        >
                                            {uploadingAttachment ? (
                                                <Loader2 className="size-5 animate-spin" aria-hidden="true" />
                                            ) : (
                                                <Send className="size-5" aria-hidden="true" />
                                            )}
                                        </button>
                                    </form>
                                </div>
                            </>
                        ) : (
                            <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
                                <div className="size-20 bg-brand-tint/30 rounded-full flex items-center justify-center mb-5">
                                    <MessageSquare className="size-10 text-brand-primary" aria-hidden="true" />
                                </div>
                                <h2 className="text-2xl font-display font-bold text-text-primary mb-2">
                                    Your Messages
                                </h2>
                                <p className="text-text-secondary max-w-xs text-sm mb-7">
                                    Send private messages and photos to a friend or group.
                                </p>
                                <button
                                    type="button"
                                    onClick={() => setIsNewChatOpen(true)}
                                    className="min-h-[48px] px-7 py-3 bg-brand-primary hover:bg-primary-hover text-on-brand rounded-xl font-bold shadow-md transition-colors"
                                >
                                    Start Chatting
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* New Message Dialog */}
            <Dialog
                open={isNewChatOpen}
                onClose={() => {
                    setIsNewChatOpen(false);
                    setUserSearchQuery('');
                    setSearchResults([]);
                }}
                title="New Message"
                description="Search for someone by name or username to start chatting."
                className="max-w-md"
            >
                <div className="space-y-4">
                    <div className="relative">
                        <Search
                            className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-text-tertiary pointer-events-none"
                            aria-hidden="true"
                        />
                        <input
                            type="search"
                            aria-label="Search people"
                            placeholder="Search people..."
                            value={userSearchQuery}
                            onChange={(e) => setUserSearchQuery(e.target.value)}
                            className="w-full min-h-[46px] pl-10 pr-4 py-2.5 bg-bg-base border border-border-ui rounded-xl outline-none text-sm focus:ring-2 focus:ring-brand-primary text-text-primary placeholder:text-text-tertiary"
                        />
                    </div>

                    <div className="max-h-[300px] overflow-y-auto space-y-1.5 custom-scrollbar">
                        {isSearchingUsers ? (
                            <div className="flex justify-center py-6">
                                <Loader2 className="size-6 animate-spin text-brand-primary" aria-label="Searching users" />
                            </div>
                        ) : searchResults.length > 0 ? (
                            searchResults.map((u) => {
                                const fullName =
                                    u.full_name || [u.first_name, u.last_name].filter(Boolean).join(' ');
                                return (
                                    <button
                                        key={getId(u)}
                                        type="button"
                                        onClick={() => startNewChat(u)}
                                        className="w-full min-h-[56px] flex items-center gap-3 p-2.5 hover:bg-bg-muted rounded-xl transition-colors text-left"
                                    >
                                        <UserAvatar
                                            src={u.avatar_url}
                                            name={fullName || u.username}
                                            alt={u.username}
                                            size={40}
                                            className="border border-border-default"
                                        />
                                        <div className="min-w-0">
                                            <p className="font-bold text-sm text-text-primary truncate">
                                                @{u.username}
                                            </p>
                                            {fullName && (
                                                <p className="text-xs text-text-secondary truncate">
                                                    {fullName}
                                                </p>
                                            )}
                                        </div>
                                    </button>
                                );
                            })
                        ) : userSearchQuery.trim().length >= 2 ? (
                            <p className="text-center text-text-secondary text-sm py-6">
                                No users found.
                            </p>
                        ) : (
                            <p className="text-center text-text-tertiary text-xs py-6">
                                Type at least 2 characters to search.
                            </p>
                        )}
                    </div>
                </div>
            </Dialog>

            {/* Delete Conversation Dialog */}
            <Dialog
                open={Boolean(chatToDelete)}
                onClose={() => {
                    if (!deletingChat) setChatToDelete(null);
                }}
                title="Delete Conversation?"
                description="Are you sure you want to delete this conversation? This action cannot be undone."
                className="max-w-sm"
            >
                <div className="flex gap-3 justify-end">
                    <button
                        type="button"
                        disabled={deletingChat}
                        onClick={() => setChatToDelete(null)}
                        className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold text-text-primary bg-bg-subtle hover:bg-bg-muted border border-border-default transition-colors disabled:opacity-60"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        disabled={deletingChat}
                        onClick={confirmDeleteChat}
                        className="min-h-[44px] px-5 py-2 rounded-xl text-sm font-bold bg-red-800 hover:bg-red-900 text-white transition-colors flex items-center gap-2 disabled:opacity-60"
                    >
                        {deletingChat && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                        Delete
                    </button>
                </div>
            </Dialog>
        </>
    );
};

export default Messages;
