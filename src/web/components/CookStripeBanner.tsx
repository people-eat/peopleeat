import type { ReactNode } from 'react';

import { cn } from '../utils/cn';

import { AppImage } from './AppImage';

export function CookStripeBanner({
    title,
    titleAccessory,
    body,
    action,
    className,
}: {
    title: string;
    titleAccessory?: ReactNode;
    body: string;
    action: ReactNode;
    className?: string;
}) {
    return (
        <div
            data-slot="cook-stripe-banner"
            className={cn(
                'flex flex-col gap-4 overflow-hidden rounded-xl border border-border bg-card p-4',
                'sm:flex-row sm:items-center sm:gap-6 sm:p-0',
                className,
            )}
        >
            <div className="flex min-w-0 items-center gap-3 sm:flex-1 sm:gap-0">
                <AppImage src="/stripe.png" alt="" className="size-12 shrink-0 rounded-lg sm:size-20 sm:rounded-none" />
                <div className="grid min-w-0 gap-0.5 sm:px-4">
                    <div className="flex min-w-0 items-center gap-1.5">
                        <p className="font-medium text-foreground">{title}</p>
                        {titleAccessory}
                    </div>
                    <p className="text-sm text-muted-foreground">{body}</p>
                </div>
            </div>
            <div
                data-slot="cook-stripe-banner-action"
                className="flex w-full min-w-0 flex-col gap-2 sm:w-auto sm:shrink-0 sm:flex-row sm:flex-wrap sm:justify-end sm:p-4 [&_button]:w-full sm:[&_button]:w-auto"
            >
                {action}
            </div>
        </div>
    );
}
