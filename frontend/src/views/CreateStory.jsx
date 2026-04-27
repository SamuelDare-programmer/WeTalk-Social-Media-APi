"use client";
import React, { useState } from 'react';
import { Clapperboard, X, Wand2, Type, Music, Loader2, Info } from 'lucide-react';
import { useNavigate } from '../lib/react-router-dom';
import axios from '../api/axios';

const CreateStory = () => {
    const [selectedFile, setSelectedFile] = useState(null);
    const [previewUrl, setPreviewUrl] = useState(null);
    const [caption, setCaption] = useState('');
    const [loading, setLoading] = useState(false);
    const navigate = useNavigate();

    const handleFileChange = (e) => {
        const file = e.target.files[0];
        if (file) {
            setSelectedFile(file);
            setPreviewUrl(URL.createObjectURL(file));
        }
    };

    const handleSubmit = async () => {
        if (!selectedFile) return;

        setLoading(true);
        try {
            // 1. Upload Media First
            const formData = new FormData();
            formData.append('file', selectedFile);

            // Determine endpoint based on file type
            const isVideo = selectedFile.type.startsWith('video');
            const uploadEndpoint = isVideo ? '/posts/upload/video' : '/posts/upload/image';

            const uploadRes = await axios.post(uploadEndpoint, formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });

            const mediaId = uploadRes.data.media_id;

            // 2. Create Story with Media ID
            await axios.post('/stories/', {
                media_id: mediaId,
                caption: caption
            });

            navigate('/');
        } catch (err) {
            console.error('Failed to upload story', err);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="h-[calc(100vh-120px)] flex flex-col items-center justify-center animate-in zoom-in-95 duration-700">
            <div className="relative w-full max-w-md aspect-[9/16] bg-bg-surface rounded-[2rem] shadow-2xl overflow-hidden flex flex-col border border-border-default/50">
                {previewUrl ? (
                    <div className="relative flex-1 flex flex-col h-full">
                        <div className="relative flex-1 bg-black overflow-hidden h-full">
                            {selectedFile.type.startsWith('video') ? (
                                <video src={previewUrl} className="w-full h-full object-cover" autoPlay loop muted playsInline />
                            ) : (
                                <img src={previewUrl} className="w-full h-full object-cover" alt="" />
                            )}

                            {/* Gradient Overlay for visibility */}
                            <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-black/80 pointer-events-none" />

                            {/* Overlay Controls */}
                            <div className="absolute top-6 right-6 flex flex-col gap-4 z-30">
                                <button onClick={() => { setSelectedFile(null); setPreviewUrl(null); }} className="p-2 bg-black/40 backdrop-blur-md text-white rounded-full hover:bg-black/60 transition-colors"><X className="size-6" /></button>
                                <button className="p-2 bg-black/40 backdrop-blur-md text-white rounded-full hover:bg-black/60 transition-colors"><Type className="size-6" /></button>
                                <button className="p-2 bg-black/40 backdrop-blur-md text-white rounded-full hover:bg-black/60 transition-colors"><Wand2 className="size-6" /></button>
                                <button className="p-2 bg-black/40 backdrop-blur-md text-white rounded-full hover:bg-black/60 transition-colors"><Music className="size-6" /></button>
                            </div>
                        </div>

                        {/* Caption Input Area */}
                        <div className="absolute bottom-24 left-0 right-0 z-30 px-6">
                            <div className="bg-white/10 backdrop-blur-md rounded-xl border border-white/10 p-1">
                                <input
                                    type="text"
                                    value={caption}
                                    onChange={(e) => setCaption(e.target.value)}
                                    placeholder="Add a caption..."
                                    className="w-full bg-transparent text-white placeholder-white/70 text-center outline-none font-medium text-lg py-2"
                                />
                            </div>
                        </div>

                        <div className="absolute bottom-6 left-0 right-0 px-6 flex gap-3 z-30">
                            <button
                                onClick={() => navigate('/')}
                                className="flex-1 py-3 bg-black/20 backdrop-blur-md text-white font-bold rounded-full hover:bg-black/30 transition-all border border-white/10 font-display"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleSubmit}
                                disabled={loading}
                                className="flex-[2] px-8 py-3 bg-brand-primary text-white font-black rounded-full hover:opacity-90 active:scale-95 transition-all shadow-xl shadow-brand-primary/20 flex items-center justify-center gap-2 disabled:opacity-50 font-display"
                            >
                                {loading ? <Loader2 className="size-5 animate-spin" /> : 'Share Story'}
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
                        <div className="size-20 bg-brand-primary/5 rounded-full flex items-center justify-center mb-6">
                            <Clapperboard className="size-10 text-brand-primary/40" />
                        </div>
                        <h3 className="text-2xl font-black text-text-primary mb-2 font-display">Capture the Moment</h3>
                        <p className="text-text-tertiary text-sm mb-8 font-medium">Your story will grace your profile for 24 hours.</p>

                        <label className="px-8 py-4 bg-brand-primary text-white font-black rounded-full shadow-xl shadow-brand-primary/20 hover:scale-105 active:scale-95 transition-all cursor-pointer font-display tracking-wide">
                            Select Media
                            <input type="file" className="hidden" accept="image/*,video/*" onChange={handleFileChange} />
                        </label>
                    </div>
                )}
            </div>

            <p className="mt-8 text-text-tertiary font-medium flex items-center gap-2 text-sm italic">
                <InfoIcon className="size-4" />
                Vertical visuals are recommended for the most immersive experience.
            </p>
        </div>
    );
};

const InfoIcon = ({ className }) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></svg>
);

export default CreateStory;
