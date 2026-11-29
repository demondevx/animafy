// @ts-ignore: twemoji-parser might not have complete type definitions available.
import { parse } from 'twemoji-parser';

export class EmojiFetcher {
    /**
     * Resolves a Unicode emoji string to its active jsDelivr Twemoji SVG URL.
     * Replaces the retired twemoji.maxcdn.com host with jdecked/twemoji CDN.
     */
    public static getTwemojiUrl(unicodeEmoji: string): string | null {
        try {
            const entities = parse(unicodeEmoji, {
                assetType: 'svg',
                buildUrl: (codepoints: string, assetType: string) =>
                    `https://cdn.jsdelivr.net/gh/jdecked/twemoji@latest/assets/${assetType}/${codepoints}.${assetType}`
            });
            if (entities.length > 0) {
                return entities[0].url.replace(
                    'https://twemoji.maxcdn.com/v/latest/',
                    'https://cdn.jsdelivr.net/gh/jdecked/twemoji@latest/assets/'
                );
            }
        } catch {
            // Ignore parse failures; fallback OS emoji font will render instead.
        }
        return null;
    }

    /**
     * Constructs the official Discord CDN URL for a custom emoji.
     */
    public static getDiscordEmojiUrl(id: string, animated: boolean = false): string {
        const extension = animated ? 'gif' : 'png';
        return `https://cdn.discordapp.com/emojis/${id}.${extension}`;
    }
}
