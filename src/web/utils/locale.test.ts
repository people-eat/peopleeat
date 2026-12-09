import { describe, expect, it } from 'vitest';

import {
    buildLocaleHref,
    buildLocalePath,
    isWorkspaceNoDocumentScrollPath,
    localeFromAcceptLanguage,
    localePath,
    pathWithoutLocale,
} from './locale';

describe('localePath', () => {
    it('leaves default-locale paths unprefixed', () => {
        expect(localePath('de', '/log-on')).toBe('/log-on');
    });

    it('prefixes non-default locales', () => {
        expect(localePath('en', '/log-on')).toBe('/en/log-on');
        expect(localePath('en', '/')).toBe('/en');
        expect(localePath('fr', '/log-on')).toBe('/fr/log-on');
        expect(localePath('it', '/')).toBe('/it');
        expect(localePath('ru', '/log-on')).toBe('/ru/log-on');
        expect(localePath('nl', '/log-on')).toBe('/nl/log-on');
    });

    it('does not double-prefix an already-prefixed path', () => {
        expect(localePath('en', '/en/log-on')).toBe('/en/log-on');
        expect(localePath('en', '/en/en/log-on')).toBe('/en/log-on');
    });
});

describe('pathWithoutLocale', () => {
    it('strips the non-default locale prefix', () => {
        expect(pathWithoutLocale('/en/admin/users', 'en')).toBe('/admin/users');
        expect(pathWithoutLocale('/en', 'en')).toBe('/');
    });

    it('strips from the path even when the claimed locale is default', () => {
        expect(pathWithoutLocale('/en/about', 'de')).toBe('/about');
    });

    it('collapses doubled locale prefixes', () => {
        expect(pathWithoutLocale('/en/en/about')).toBe('/about');
        expect(pathWithoutLocale('/en/en')).toBe('/');
    });

    it('leaves default-locale paths unchanged', () => {
        expect(pathWithoutLocale('/admin/users', 'de')).toBe('/admin/users');
    });

    it('strips an explicit German prefix so the switcher cannot nest it', () => {
        expect(pathWithoutLocale('/de/about')).toBe('/about');
        expect(pathWithoutLocale('/de')).toBe('/');
    });

    it('strips french, italian, Russian, and Dutch prefixes', () => {
        expect(pathWithoutLocale('/fr/about')).toBe('/about');
        expect(pathWithoutLocale('/it/log-on')).toBe('/log-on');
        expect(pathWithoutLocale('/ru/about')).toBe('/about');
        expect(pathWithoutLocale('/nl/about')).toBe('/about');
    });
});

describe('localeFromAcceptLanguage', () => {
    it('prefers french, italian, Russian, and Dutch when the visitor asks for them', () => {
        expect(localeFromAcceptLanguage('fr,en;q=0.8')).toBe('fr');
        expect(localeFromAcceptLanguage('fr-FR,fr;q=0.9')).toBe('fr');
        expect(localeFromAcceptLanguage('it-IT,it;q=0.9,en;q=0.8')).toBe('it');
        expect(localeFromAcceptLanguage('ru-RU,ru;q=0.9,en;q=0.8')).toBe('ru');
        expect(localeFromAcceptLanguage('nl-NL,nl;q=0.9,en;q=0.8')).toBe('nl');
    });
});

describe('buildLocalePath', () => {
    it('rewrites unprefixed paths to the target locale', () => {
        expect(buildLocalePath('/about', 'de', 'en')).toBe('/en/about');
        expect(buildLocalePath('/about', 'en', 'de')).toBe('/about');
        expect(buildLocalePath('/', 'de', 'en')).toBe('/en');
    });

    it('does not double-prefix when the path already has a locale', () => {
        expect(buildLocalePath('/en/about', 'de', 'en')).toBe('/en/about');
        expect(buildLocalePath('/en/en/about', 'de', 'en')).toBe('/en/about');
    });

    it('strips to default locale from a prefixed path', () => {
        expect(buildLocalePath('/en/about', 'en', 'de')).toBe('/about');
    });
});

describe('buildLocaleHref', () => {
    it('preserves search and hash when rewriting locale', () => {
        expect(
            buildLocaleHref({ pathname: '/en/admin/booking-requests/a/offers/b', searchStr: '?tab=costs', hash: '#price' }, 'en', 'de'),
        ).toBe('/admin/booking-requests/a/offers/b?tab=costs#price');
        expect(buildLocaleHref({ pathname: '/about', searchStr: '?x=1' }, 'de', 'en')).toBe('/en/about?x=1');
    });

    it('works without search or hash', () => {
        expect(buildLocaleHref({ pathname: '/en/about' }, 'en', 'de')).toBe('/about');
    });
});

describe('isWorkspaceNoDocumentScrollPath', () => {
    it('matches admin, profile, and booking-request form workspaces', () => {
        expect(isWorkspaceNoDocumentScrollPath('/admin')).toBe(true);
        expect(isWorkspaceNoDocumentScrollPath('/admin/users')).toBe(true);
        expect(isWorkspaceNoDocumentScrollPath('/profile')).toBe(true);
        expect(isWorkspaceNoDocumentScrollPath('/profile/booking-requests')).toBe(true);
        expect(isWorkspaceNoDocumentScrollPath('/booking-request/form')).toBe(true);
        expect(isWorkspaceNoDocumentScrollPath('/booking-request/abc/submitted')).toBe(true);
    });

    it('leaves public document-scroll routes alone', () => {
        expect(isWorkspaceNoDocumentScrollPath('/')).toBe(false);
        expect(isWorkspaceNoDocumentScrollPath('/how-to-become-a-chef')).toBe(false);
        expect(isWorkspaceNoDocumentScrollPath('/booking-request')).toBe(false);
        expect(isWorkspaceNoDocumentScrollPath('/booking-request/abc')).toBe(false);
    });
});
