import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import UserAvatar from './UserAvatar';

describe('UserAvatar', () => {
    it('renders deterministic initials when no src is provided', () => {
        render(<UserAvatar name="Ada Lovelace" />);
        const fallback = screen.getByRole('img', { name: 'Ada Lovelace' });
        expect(fallback).toHaveTextContent('AL');
    });

    it('blocks ui-avatars.com URLs and falls back to initials', () => {
        render(
            <UserAvatar
                name="Grace Hopper"
                src="https://ui-avatars.com/api/?name=Grace+Hopper"
            />
        );
        const fallback = screen.getByRole('img', { name: 'Grace Hopper' });
        expect(fallback.tagName).toBe('SPAN');
        expect(fallback).toHaveTextContent('GH');
    });

    it('renders an img element for a valid https image URL', () => {
        const avatarUrl = 'https://res.cloudinary.com/demo/image/upload/sample.jpg';
        render(<UserAvatar name="Alan Turing" src={avatarUrl} />);
        const img = screen.getByRole('img', { name: 'Alan Turing' });
        expect(img.tagName).toBe('IMG');
        expect(img).toHaveAttribute('src', avatarUrl);
    });
});
