"use client";
import React, { useEffect } from 'react';
import NextLink from 'next/link';
import { useRouter, usePathname, useSearchParams as useNextSearchParams, useParams as useNextParams } from 'next/navigation';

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

    return (to, options = {}) => {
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
    const pathname = usePathname();
    const searchParams = useNextSearchParams();

    return {
        pathname: pathname || '',
        search: searchParams?.toString() ? `?${searchParams.toString()}` : '',
        hash: typeof window !== 'undefined' ? window.location.hash : '',
        state: undefined,
    };
};

export const useParams = () => {
    return useNextParams();
};

export const useSearchParams = () => {
    const searchParams = useNextSearchParams();

    const setSearchParams = () => {
        throw new Error('setSearchParams is not implemented in the Next.js router shim');
    };

    return [searchParams, setSearchParams];
};

export const Navigate = ({ to, replace = false }) => {
    const router = useRouter();

    useEffect(() => {
        const href = toHref(to);
        if (replace) {
            router.replace(href);
        } else {
            router.push(href);
        }
    }, [router, replace, to]);

    return null;
};

export const BrowserRouter = ({ children }) => <>{children}</>;
export const Routes = ({ children }) => <>{children}</>;
export const Route = ({ children }) => <>{children}</>;
export const Outlet = ({ children }) => <>{children}</>;
