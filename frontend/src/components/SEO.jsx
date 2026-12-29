"use client";
import { useEffect } from 'react';

const SEO = ({ title, description }) => {
    useEffect(() => {
        if (typeof document === 'undefined') return;

        document.title = title ? `${title} | Aura` : 'Aura';

        if (description) {
            let metaDescription = document.querySelector('meta[name="description"]');
            if (metaDescription) {
                metaDescription.setAttribute('content', description);
            } else {
                metaDescription = document.createElement('meta');
                metaDescription.setAttribute('name', 'description');
                metaDescription.setAttribute('content', description);
                document.head.appendChild(metaDescription);
            }
        }
    }, [title, description]);

    return null;
};

export default SEO;
