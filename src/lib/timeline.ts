import timelineData from "../../public/timeline.json";

export interface Link {
	url: string | null;
	published: string | null;
}

export interface Instance {
	instance_type: string;
	instance_category: string;
	instance_generation: string;
	release_month: string;
	release_year: number;
	product_page: string;
	announcement?: Link | null;
	blog_post?: Link | null;
}

/** One timeline row: the instances of a family that share a product page and an AWS announcement */
export interface FamilyGroup {
	family: string;
	instances: string[];
	productPage: string;
	previous: boolean;
	/** The AWS blog post stands in where there is no announcement */
	announcement: { url: string; published: string | null; source: "announcement" | "blog post" } | null;
}

export interface CategoryGroup {
	category: string;
	families: FamilyGroup[];
}

export interface MonthGroup {
	month: string;
	count: number;
	categories: CategoryGroup[];
}

export interface YearGroup {
	year: number;
	count: number;
	months: MonthGroup[];
}

const MONTHS = [
	"January", "February", "March", "April", "May", "June",
	"July", "August", "September", "October", "November", "December",
];

/** Stable colour slot per category, mapped to CSS tokens in global.css */
export const CATEGORY_TONE: Record<string, string> = {
	"General Purpose": "blue",
	"Compute Optimized": "orange",
	"Memory Optimized": "violet",
	"Storage Optimized": "teal",
	"Accelerated Computing": "pink",
	"HPC Optimized": "red",
	"Cluster Compute": "slate",
	"Cluster GPU": "slate",
	"High I/O": "slate",
	Micro: "slate",
};

export const toneOf = (category: string) => CATEGORY_TONE[category] ?? "slate";

export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");

export function getFamily(instanceType: string): string {
	const dot = instanceType.lastIndexOf(".");
	return dot !== -1 ? instanceType.substring(0, dot) : instanceType;
}

export function getSize(instanceType: string): string {
	const dot = instanceType.lastIndexOf(".");
	return dot !== -1 ? instanceType.substring(dot + 1) : instanceType;
}

export const release: string = timelineData.release;
export const published: string = timelineData.published;
export const instances = timelineData.instances as Instance[];

export function buildTimeline(): YearGroup[] {
	const years = new Map<number, YearGroup>();

	for (const inst of instances) {
		let y = years.get(inst.release_year);
		if (!y) {
			y = { year: inst.release_year, count: 0, months: [] };
			years.set(inst.release_year, y);
		}
		y.count++;

		let m = y.months.find((x) => x.month === inst.release_month);
		if (!m) {
			m = { month: inst.release_month, count: 0, categories: [] };
			y.months.push(m);
		}
		m.count++;

		let c = m.categories.find((x) => x.category === inst.instance_category);
		if (!c) {
			c = { category: inst.instance_category, families: [] };
			m.categories.push(c);
		}

		const family = getFamily(inst.instance_type);
		const source = inst.announcement?.url ? "announcement" : "blog post";
		const link = source === "announcement" ? inst.announcement : inst.blog_post;
		const announcement = link?.url ? { url: link.url, published: link.published, source } as const : null;
		let f = c.families.find(
			(x) => x.family === family && x.productPage === inst.product_page && x.announcement?.url === announcement?.url,
		);
		if (!f) {
			f = {
				family,
				instances: [],
				productPage: inst.product_page,
				previous: inst.instance_generation === "Previous generation",
				announcement,
			};
			c.families.push(f);
		}
		f.instances.push(inst.instance_type);
	}

	const result = [...years.values()].sort((a, b) => b.year - a.year);
	for (const y of result) {
		y.months.sort((a, b) => MONTHS.indexOf(b.month) - MONTHS.indexOf(a.month));
	}
	return result;
}

export function categoryCounts(): { category: string; count: number }[] {
	const counts = new Map<string, number>();
	for (const i of instances) counts.set(i.instance_category, (counts.get(i.instance_category) ?? 0) + 1);
	return [...counts.entries()]
		.map(([category, count]) => ({ category, count }))
		.sort((a, b) => b.count - a.count);
}

/** Filter key: major categories get their own chip, legacy one-offs share "other" (the Legacy chip, which also shows previous generations) */
export const filterKey = (category: string) => (toneOf(category) === "slate" ? "other" : slug(category));

export function filterChips(): { key: string; label: string; tone: string; count: number }[] {
	const chips = new Map<string, { key: string; label: string; tone: string; count: number }>();
	for (const { category, count } of categoryCounts()) {
		const key = filterKey(category);
		const chip = chips.get(key) ?? { key, label: key === "other" ? "Legacy" : category, tone: toneOf(category), count: 0 };
		chip.count += count;
		chips.set(key, chip);
	}
	return [...chips.values()].sort((a, b) => (a.key === "other" ? 1 : b.key === "other" ? -1 : b.count - a.count));
}

/**
 * Branches for the hero's relay figure: EC2 is the hub, each branch an instance
 * category, each leaf a current flagship family with the year it debuted.
 * Each branch has three fixed leaf slots; null leaves a slot empty, so the
 * other leaves keep their place.
 */
type Leaf = [string, number] | null;

const FLEET: [string, (string | null)[]][] = [
	["General", [null, "t8i", "mac-m3ultra"]],
	["Compute", ["c9g", "c8i", null]],
	["Memory", ["r9g", null, "u7i-6tb"]],
	["Accelerated", ["p6-b300", "g7", "trn2"]],
];

export function fleetBranches(): [string, Leaf[]][] {
	const debut = new Map<string, number>();
	for (const i of instances) {
		const f = getFamily(i.instance_type);
		debut.set(f, Math.min(debut.get(f) ?? Infinity, i.release_year));
	}
	return FLEET.map(([cat, fams]) => [cat, fams.map((f): Leaf => (f && debut.has(f) ? [f, debut.get(f)!] : null))]);
}
