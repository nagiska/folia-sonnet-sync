import { resolveThemeFontStack, resolveThemeFontWeight } from '@/utils/fontStacks';
import { buildLineGraphemeTimeline, type GraphemeTiming } from '@/utils/lyrics/graphemeTiming';
import type { FoliumStageContext } from '../folium/contract';
import type { AndroidLyricAnimation } from './modPackage';

// The trusted renderer owns all DOM and timing. Community packages supply bounded numbers only.

const MAX_ANIMATED_GRAPHEMES = 160;
const PAINT_STEPS = 20;

type Glyph = GraphemeTiming & { node: HTMLSpanElement; phase: number };

/** Draw one lyric line; only DOM presentation changes on lyric-clock ticks. */
export const mountAndroidAurora = (
    container: HTMLElement, ctx: FoliumStageContext, animation: AndroidLyricAnimation,
): (() => void) => {
    const outer = document.createElement('div');
    outer.className = 'pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden px-[8%]';
    const text = document.createElement('div');
    text.className = 'max-w-full whitespace-pre-wrap break-words text-center leading-snug';
    text.dir = 'auto';
    outer.append(text);
    container.append(outer);

    let index = -2;
    let glyphs: Glyph[] = [];
    let isDaylight = false;
    let calm = false;

    const showLine = (next: number) => {
        index = next;
        const line = next < 0 ? undefined : ctx.lines.at(next);
        glyphs = [];
        text.replaceChildren();
        if (!line) return;
        if (line.fullText.length > 512 || line.words.length > MAX_ANIMATED_GRAPHEMES) {
            text.textContent = line.fullText;
            return;
        }
        const timing = buildLineGraphemeTimeline({
            words: line.words, fullText: line.fullText, startTime: line.startTime, endTime: line.endTime,
        });
        if (timing.length > MAX_ANIMATED_GRAPHEMES) {
            text.textContent = line.fullText;
            return;
        }
        const fragment = document.createDocumentFragment();
        glyphs = timing.map(part => {
            const node = document.createElement('span');
            node.textContent = part.char;
            node.style.position = 'relative';
            fragment.append(node);
            return { ...part, node, phase: -1 };
        });
        text.append(fragment);
    };

    const draw = (seconds: number) => {
        if (outer.hidden) return;
        const next = ctx.staticMode ? (ctx.staticLineIndex ?? ctx.getLineIndex()) : ctx.getLineIndex();
        if (index !== next) showLine(next);
        for (const [offset, glyph] of glyphs.entries()) {
            const progress = ctx.staticMode ? 1 : Math.min(1, Math.max(0, (seconds - glyph.startTime) / Math.max(0.001, glyph.endTime - glyph.startTime)));
            const phase = Math.round(progress * PAINT_STEPS);
            if (glyph.phase === phase) continue;
            glyph.phase = phase;
            const hue = Math.round((animation.hue + offset * 7 + phase * animation.sweep / PAINT_STEPS) % 360);
            const active = !calm && phase > 0 && phase < PAINT_STEPS;
            const color = `hsl(${hue} 86% ${isDaylight ? 33 : 68}%)`;
            glyph.node.style.color = phase === 0 ? 'var(--android-aurora-waiting)' : color;
            glyph.node.style.textShadow = active && animation.glowPx > 0 ? `0 0 ${animation.glowPx}px ${color}` : '';
            glyph.node.style.top = active && animation.liftPx > 0 ? `-${animation.liftPx}px` : '';
        }
    };

    const refresh = () => {
        const theme = ctx.getTheme();
        const display = ctx.getDisplay();
        const nextCalm = theme.animationIntensity === 'calm';
        if (isDaylight !== theme.isDaylight || calm !== nextCalm) {
            isDaylight = theme.isDaylight;
            calm = nextCalm;
            for (const glyph of glyphs) glyph.phase = -1;
        }
        outer.hidden = !display.showText;
        // The flex display class can override the browser's hidden attribute.
        outer.style.display = outer.hidden ? 'none' : '';
        text.style.color = theme.primaryColor;
        text.style.setProperty('--android-aurora-waiting', theme.secondaryColor);
        text.style.fontFamily = resolveThemeFontStack(theme);
        text.style.fontWeight = String(resolveThemeFontWeight(theme, 500));
        const scale = display.lyricsFontScale;
        text.style.fontSize = `clamp(${1.4 * scale}rem, ${6 * scale}vw, ${3.8 * scale}rem)`;
        draw(ctx.lyricTime.get());
    };

    refresh();
    const offChange = ctx.onChange(refresh);
    const offTime = ctx.staticMode ? null : ctx.onLyricTime(draw);
    return () => {
        offTime?.();
        offChange();
        outer.remove();
    };
};
