import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ToastProvider, useToast } from './ToastProvider';

function ToastTrigger() {
    const toast = useToast();
    return (
        <button
            type="button"
            onClick={() => toast.success('Profile saved successfully.', 0)}
        >
            Trigger toast
        </button>
    );
}

describe('ToastProvider', () => {
    it('renders a toast via useToast and dismisses it when clicked', () => {
        render(
            <ToastProvider>
                <ToastTrigger />
            </ToastProvider>
        );

        fireEvent.click(screen.getByRole('button', { name: 'Trigger toast' }));

        const status = screen.getByRole('status');
        expect(status).toHaveTextContent('Profile saved successfully.');

        fireEvent.click(
            screen.getByRole('button', { name: 'Dismiss notification' })
        );
        expect(
            screen.queryByText('Profile saved successfully.')
        ).not.toBeInTheDocument();
    });
});
