import { SoupIcon } from 'lucide-react';

import { useT } from '../hooks/useT';

import { AppImage } from './AppImage';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './base/dialog';

export function MealDetailsDialog({
    open,
    onOpenChange,
    title,
    description,
    imageUrl,
    dialogTitle,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    description: string;
    imageUrl?: string | null;
    dialogTitle?: string;
}) {
    const { t } = useT('common');
    const headerTitle = dialogTitle?.trim() || title;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-3xl">
                <DialogHeader>
                    <DialogTitle>{headerTitle}</DialogTitle>
                    <DialogDescription className="sr-only">{t('mealDetails.title')}</DialogDescription>
                </DialogHeader>
                <div className="flex flex-col justify-start gap-8 lg:flex-row">
                    {imageUrl ? (
                        <div className="aspect-square w-56 shrink-0 lg:w-80">
                            <AppImage
                                priority
                                src={imageUrl}
                                alt={t('imageAlt.photoOf', { name: title })}
                                className="size-full rounded-2xl object-cover"
                            />
                        </div>
                    ) : (
                        <div className="flex aspect-square w-56 shrink-0 flex-col items-center justify-center gap-4 rounded-2xl bg-secondary p-8 text-muted-foreground lg:w-80">
                            <SoupIcon className="size-8" aria-hidden />
                            <p>{t('contentSections.missing.image')}</p>
                        </div>
                    )}
                    <div className="flex min-w-0 flex-col gap-4">
                        <h2 className="text-xl font-semibold">{title}</h2>
                        {description.trim().length > 0 ? <p className="whitespace-pre-wrap text-muted-foreground">{description}</p> : null}
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
