import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import Dialog from './Dialog';

describe('Dialog', () => {
    it('renders accessible dialog semantics when open', () => {
        render(
            <Dialog open onClose={vi.fn()} title="Edit settings">
                <p>Dialog content</p>
            </Dialog>
        );

        const dialog = screen.getByRole('dialog', { name: 'Edit settings' });
        expect(dialog).toHaveAttribute('aria-modal', 'true');
        expect(screen.getByText('Dialog content')).toBeInTheDocument();
    });

    it('calls onClose when Escape is pressed', () => {
        const onClose = vi.fn();
        render(
            <Dialog open onClose={onClose} ariaLabel="Confirm action">
                <button type="button">OK</button>
            </Dialog>
        );

        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('calls onClose when clicking the backdrop overlay', () => {
        const onClose = vi.fn();
        render(
            <Dialog open onClose={onClose} ariaLabel="Backdrop test">
                <p>Inside</p>
            </Dialog>
        );

        const dialog = screen.getByRole('dialog', { name: 'Backdrop test' });
        const backdrop = dialog.parentElement;
        expect(backdrop).not.toBeNull();
        if (backdrop) {
            fireEvent.mouseDown(backdrop);
        }
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});
