"use client";
import { useEffect } from 'react';

const SEO = ({ title, description }) => {
  useEffect(() => {
    if (title) {
      document.title = `${title} | WeTalk`;
    } else {
      document.title = 'WeTalk';
    }

    if (description) {
      let metaDescription = document.querySelector('meta[name="description"]');
      if (metaDescription) {
        metaDescription.setAttribute('content', description);
      } else {
        metaDescription = document.createElement('meta');
        metaDescription.name = 'description';
        metaDescription.content = description;
        document.head.appendChild(metaDescription);
      }
    }
  }, [title, description]);

  return null;
};

export default SEO;
