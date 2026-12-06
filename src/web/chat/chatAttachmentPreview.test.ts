import { describe, expect, it } from 'vitest';

import { previewKindFor } from './chatAttachmentPreview';

describe('previewKindFor', () => {
    it('classifies image MIME types as image', () => {
        // Arrange — nothing
        // Act / Assert
        expect(previewKindFor('image/png')).toBe('image');
        expect(previewKindFor('image/jpeg')).toBe('image');
        expect(previewKindFor('image/svg+xml')).toBe('image');
        // Mixed-case media types still classify — browsers don't normalize.
        expect(previewKindFor('Image/PNG')).toBe('image');
    });

    it('classifies audio MIME types as audio', () => {
        expect(previewKindFor('audio/ogg')).toBe('audio');
        expect(previewKindFor('audio/mpeg')).toBe('audio');
        expect(previewKindFor('Audio/AAC')).toBe('audio');
    });

    it('classifies markdown variants as markdown', () => {
        // Arrange — nothing
        // Act / Assert
        expect(previewKindFor('text/markdown')).toBe('markdown');
        expect(previewKindFor('text/x-markdown')).toBe('markdown');
    });

    it('classifies plain and code-ish MIME types as text', () => {
        // Arrange — nothing
        // Act / Assert
        expect(previewKindFor('text/plain')).toBe('text');
        expect(previewKindFor('text/csv')).toBe('text');
        expect(previewKindFor('application/json')).toBe('text');
        expect(previewKindFor('application/yaml')).toBe('text');
        expect(previewKindFor('application/javascript')).toBe('text');
        // Unknown text/* still routes to text — safe default since the
        // dialog renders it in a `<pre>` block.
        expect(previewKindFor('text/x-anything')).toBe('text');
    });

    it('falls back to other for binary or unknown types', () => {
        // Arrange — nothing
        // Act / Assert
        expect(previewKindFor('application/pdf')).toBe('other');
        expect(previewKindFor('application/zip')).toBe('other');
        expect(previewKindFor('application/octet-stream')).toBe('other');
        expect(previewKindFor('')).toBe('other');
    });
});
