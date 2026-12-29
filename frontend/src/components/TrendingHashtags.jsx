"use client";
import React, { useState, useEffect, useCallback } from 'react';
import { TrendingUp, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import axios from '../api/axios';
import Skeleton from './Skeleton';
import { extractApiError } from '../utils/errors';

const compactCount = (value) => {
    const num = Number(value) || 0;
    return new Intl.NumberFormat('en', {
        notation: 'compact',
        maximumFractionDigits: 1,
    }).format(num);
};

const formatPostsCount = (count) => {
    const num = Number(count) || 0;
    return `${compactCount(num)} ${num === 1 ? 'post' : 'posts'}`;
};

const TrendingHashtags = () => {
    const [trends, setTrends] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const fetchTrends = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await axios.get('/discovery/trending');
            setTrends(Array.isArray(res.data) ? res.data : []);
        } catch (err) {
            setError(extractApiError(err, 'Unable to load trending hashtags.'));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchTrends();
    }, [fetchTrends]);

    if (loading) {
        return (
            <div className="space-y-4" aria-label="Loading trending hashtags">
                <div className="flex items-center gap-2 px-1">
                    <Skeleton variant="rect" className="size-4 rounded" />
                    <Skeleton variant="text" className="h-4 w-28" />
                </div>
                <div className="space-y-2 px-1">
                    {[1, 2, 3].map((i) => (
                        <div key={i} className="space-y-1.5 py-2">
                            <Skeleton variant="text" className="h-3.5 w-24" />
                            <Skeleton variant="text" className="h-3 w-16" />
                        </div>
                    ))}
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="rounded-2xl border border-border-default bg-bg-surface p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm font-bold text-text-secondary">
                    <TrendingUp className="size-4" aria-hidden="true" />
                    <span>Trending Now</span>
                </div>
                <p className="text-xs text-text-tertiary">{error}</p>
                <button
                    type="button"
                    onClick={fetchTrends}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-border-default px-3 text-xs font-bold text-text-primary hover:bg-bg-muted transition-colors"
                >
                    <RefreshCw className="size-3.5" aria-hidden="true" />
                    Retry
                </button>
            </div>
        );
    }

    return (
        <section className="space-y-3" aria-label="Trending hashtags">
            <div className="flex items-center gap-2 px-1">
                <TrendingUp className="size-4 text-text-secondary" aria-hidden="true" />
                <h3 className="text-sm font-bold text-text-secondary">Trending Now</h3>
            </div>

            {trends.length === 0 ? (
                <p className="px-2 text-xs text-text-secondary">
                    No trending hashtags right now.
                </p>
            ) : (
                <div className="space-y-1">
                    {trends.slice(0, 5).map((trend, idx) => {
                        const rawName = String(trend.name || trend.hashtag || '').replace(/^#+/, '').trim();
                        if (!rawName) return null;
                        const count = trend.post_count ?? trend.count ?? 0;

                        return (
                            <Link
                                key={trend._id || trend.id || `${rawName}-${idx}`}
                                href={`/explore?query=${encodeURIComponent(`#${rawName}`)}&type=tag&tab=hashtags`}
                                className="flex min-h-[44px] flex-col justify-center rounded-xl px-2 py-1.5 hover:bg-bg-muted transition-colors group"
                            >
                                <span className="text-xs font-bold text-text-primary group-hover:underline truncate">
                                    #{rawName}
                                </span>
                                <span className="text-xs text-text-secondary mt-0.5">
                                    {formatPostsCount(count)}
                                </span>
                            </Link>
                        );
                    })}
                </div>
            )}
        </section>
    );
};

export default TrendingHashtags;
