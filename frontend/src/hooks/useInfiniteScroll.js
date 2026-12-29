"use client";
import { useState, useEffect, useCallback, useRef } from 'react';
import { getId } from '../utils/ids';

const useInfiniteScroll = (fetchFunction, options = {}) => {
    const { limit = 10, deduplicate = true } = options;
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(false);
    const [offset, setOffset] = useState(0);
    const [hasMore, setHasMore] = useState(true);
    const [error, setError] = useState(null);

    const isFetchingRef = useRef(false);
    const offsetRef = useRef(0);
    const hasMoreRef = useRef(true);
    const abortControllerRef = useRef(null);
    const fetchFunctionRef = useRef(fetchFunction);
    const observerRef = useRef(null);

    useEffect(() => {
        fetchFunctionRef.current = fetchFunction;
    }, [fetchFunction]);

    const loadMore = useCallback(async (reset = false) => {
        if (reset && abortControllerRef.current) {
            abortControllerRef.current.abort();
            abortControllerRef.current = null;
            isFetchingRef.current = false;
        }

        if (isFetchingRef.current || (!hasMoreRef.current && !reset)) return;

        const controller = new AbortController();
        abortControllerRef.current = controller;
        isFetchingRef.current = true;
        setLoading(true);
        setError(null);

        try {
            const currentOffset = reset ? 0 : offsetRef.current;
            const result = await fetchFunctionRef.current(currentOffset, limit, {
                signal: controller.signal,
            });

            if (controller.signal.aborted) return;

            const newItems = Array.isArray(result)
                ? result
                : (Array.isArray(result?.items) ? result.items : []);
            const rawCount = Array.isArray(result) ? newItems.length : result?.fetchedCount;
            const fetchedCount =
                typeof rawCount === 'number' && Number.isFinite(rawCount) && rawCount >= 0
                    ? rawCount
                    : newItems.length;

            if (reset) {
                setItems(newItems);
                offsetRef.current = fetchedCount;
                setOffset(fetchedCount);
            } else {
                setItems((prev) => {
                    if (!deduplicate) return [...prev, ...newItems];

                    const existingIds = new Set(
                        prev.map((item) => getId(item)).filter(Boolean)
                    );
                    const uniqueNew = newItems.filter((item) => {
                        const id = getId(item);
                        if (!id) return true;
                        return !existingIds.has(id);
                    });

                    return [...prev, ...uniqueNew];
                });
                const nextOffset = offsetRef.current + fetchedCount;
                offsetRef.current = nextOffset;
                setOffset(nextOffset);
            }

            const nextHasMore = fetchedCount >= limit;
            hasMoreRef.current = nextHasMore;
            setHasMore(nextHasMore);
        } catch (err) {
            if (
                controller.signal.aborted ||
                err?.name === 'AbortError' ||
                err?.name === 'CanceledError' ||
                err?.code === 'ERR_CANCELED'
            ) {
                return;
            }
            setError(err);
        } finally {
            if (abortControllerRef.current === controller) {
                abortControllerRef.current = null;
                isFetchingRef.current = false;
                setLoading(false);
            }
        }
    }, [limit, deduplicate]);

    // Initial load on mount
    useEffect(() => {
        loadMore(true);
        return () => {
            if (abortControllerRef.current) {
                abortControllerRef.current.abort();
                abortControllerRef.current = null;
            }
            if (observerRef.current) {
                observerRef.current.disconnect();
                observerRef.current = null;
            }
        };
    }, [loadMore]);

    const loadMoreRef = useRef(loadMore);
    useEffect(() => {
        loadMoreRef.current = loadMore;
    }, [loadMore]);

    const reset = useCallback(() => {
        setItems([]);
        offsetRef.current = 0;
        hasMoreRef.current = true;
        setOffset(0);
        setHasMore(true);
        setError(null);
        loadMoreRef.current(true);
    }, []);

    const lastElementRef = useCallback((node) => {
        if (observerRef.current) {
            observerRef.current.disconnect();
            observerRef.current = null;
        }
        if (!node || typeof IntersectionObserver === 'undefined') return;

        observerRef.current = new IntersectionObserver((entries) => {
            if (entries[0]?.isIntersecting && hasMoreRef.current && !isFetchingRef.current) {
                loadMoreRef.current(false);
            }
        });

        observerRef.current.observe(node);
    }, []);

    return { items, loading, hasMore, error, offset, lastElementRef, reset, setItems, loadMore };
};

export default useInfiniteScroll;
