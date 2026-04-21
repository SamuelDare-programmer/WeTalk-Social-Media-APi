"use client";
/* eslint-disable react-refresh/only-export-components */

import React, { useEffect } from 'react';
import NextLink from 'next/link';
import { useRouter } from 'next/router';

const toHref = (to) => {
    if (typeof to === 'string') return to;

    if (to && typeof to === 'object') {
        const pathname = to.pathname || '/';
        const search = to.search || '';
        const hash = to.hash || '';
        return `${pathname}${search}${hash}`;
    }

    return '/';
};

export const Link = ({ to, replace, ...props }) => {
    return <NextLink href={toHref(to)} replace={replace} {...props} />;
};

export const useNavigate = () => {
    const router = useRouter();

    return (to, options: { replace?: boolean } = {}) => {
        if (typeof to === 'number') {
            if (to === -1) {
                router.back();
                return;
            }

            window.history.go(to);
            return;
        }

        const href = toHref(to);
        if (options.replace) {
            router.replace(href);
        } else {
            router.push(href);
        }
    };
};

export const useLocation = () => {
    const router = useRouter();
    const asPath = router.asPath || '';
    const [pathname, search = '', hash = ''] = asPath.split(/(?=[?#])/);

    return {
        pathname: router.pathname || pathname || '',
        search: search ? search.replace(/#.*$/, '') : '',
        hash: hash.startsWith('#') ? hash : '',
        state: undefined,
    };
};

export const useParams = () => {
    const router = useRouter();
    return router.query;
};

export const useSearchParams = () => {
    const router = useRouter();
    const asPath = router.asPath || '';
    const queryString = asPath.includes('?') ? asPath.split('?')[1].split('#')[0] : '';
    const params = new URLSearchParams(queryString);

    const setSearchParams = () => {
        throw new Error('setSearchParams is not implemented in the Next.js router shim');
    };

    return [params, setSearchParams];
};

export const Navigate = ({ to, replace = false }) => {
    const navigate = useNavigate();

    useEffect(() => {
        navigate(to, { replace });
    }, [navigate, replace, to]);

    return null;
};

export const BrowserRouter = ({ children }) => <>{children}</>;
export const Routes = ({ children }) => <>{children}</>;
export const Route = ({ children }) => <>{children}</>;
export const Outlet = ({ children }) => <>{children}</>;