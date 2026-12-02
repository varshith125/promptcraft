import { GraduationCap, Gamepad2, UtensilsCrossed, Code, Music, Briefcase, Palette, Folder } from 'lucide-react';

const ICONS = {
    education: GraduationCap, gaming: Gamepad2, cooking: UtensilsCrossed, programming: Code,
    music: Music, business: Briefcase, creative: Palette,
};
const DOTS = {
    education: 'bg-blue-500', gaming: 'bg-emerald-500', cooking: 'bg-orange-500', programming: 'bg-violet-500',
    music: 'bg-amber-500', business: 'bg-sky-600', creative: 'bg-pink-500',
};

export const SUGGESTED_CATEGORIES = ['Education', 'Programming', 'Cooking', 'Business'];

export const iconFor = (name = '') => ICONS[name.toLowerCase()] || Folder;
export const dotFor = (name = '') => DOTS[name.toLowerCase()] || 'bg-zinc-400';

/** API category {id, category_name} -> UI category {id, name, icon, dot}. */
export const toCategory = (c) => ({ id: c.id, name: c.category_name, icon: iconFor(c.category_name), dot: dotFor(c.category_name) });
