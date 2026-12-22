/** Shared sticky banner chrome for partner welcome and plan B so the bar does not shift on navigation. */
export const bookingPlanBannerLayerClassName =
    'pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] min-[53.125rem]:px-8';

export const bookingPlanBannerPanelClassName =
    'pointer-events-auto mx-auto w-full max-w-[72.5rem] rounded-2xl border border-border bg-secondary/95 p-3 shadow-lg backdrop-blur min-[37.5rem]:p-4 min-[53.125rem]:min-h-[6.75rem]';

export const bookingPlanBannerCtaColumnClassName = 'grid min-w-0 min-[53.125rem]:w-[17.5rem] min-[53.125rem]:shrink-0';

export const bookingPlanBannerPrimaryButtonClassName = 'h-auto min-h-11 w-full min-[53.125rem]:min-h-12';

export const bookingPlanBannerPriceLineClassName = 'flex h-[1.5rem] items-center min-[37.5rem]:h-[1.625rem] min-[53.125rem]:h-[1.875rem]';

export const bookingPlanBannerPriceTextClassName =
    'text-[1.5rem] leading-none tracking-tight whitespace-nowrap tabular-nums min-[37.5rem]:text-[1.625rem] min-[53.125rem]:text-[1.875rem]';
