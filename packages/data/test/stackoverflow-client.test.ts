import { describe, expect, it } from "vitest";
import { createClient, listPopularTags, QuotaExhausted } from "../src/sources/stackoverflow";

type Tag = { name: string; count: number };

function fakeApi(tags: Tag[], quota = 1000, unstable = true) {
  const calls: URLSearchParams[] = [];
  let left = quota;
  const impl = (async (input: string | URL) => {
    const url = new URL(String(input));
    calls.push(url.searchParams);
    left--;
    if (left < 0) return Response.json({ error_id: 502, error_name: "throttle_violation", error_message: "too many" });
    const min = Number(url.searchParams.get("min") ?? 0);
    const max = Number(url.searchParams.get("max") ?? Infinity);
    const page = Number(url.searchParams.get("page") ?? 1);
    const size = Number(url.searchParams.get("pagesize") ?? 30);
    const matching = tags
      .filter((t) => t.count >= min && t.count <= max)
      .sort((a, b) => b.count - a.count || (unstable && calls.length % 2 ? -1 : 1) * a.name.localeCompare(b.name));
    const items = matching.slice((page - 1) * size, page * size);
    return Response.json({ items, has_more: page * size < matching.length, quota_remaining: left });
  }) as typeof fetch;
  return { impl, calls };
}

describe("listPopularTags", () => {
  it("lists every tag above the threshold even when ties come back in a different order each call", async () => {
    const tags: Tag[] = [
      ...Array.from({ length: 1000 }, (_, i) => ({ name: `t${i}`, count: 5000 - Math.floor(i / 7) })),
      ...Array.from({ length: 60 }, (_, i) => ({ name: `tie${i}`, count: 700 })),
      { name: "below", count: 499 },
    ];
    const { impl } = fakeApi(tags);
    const listed = await listPopularTags(createClient(impl, 0), 500);
    expect(listed).toHaveLength(1060);
    expect(listed.some((t) => t.name === "below")).toBe(false);
    expect(listed[0]).toEqual({ name: "t0", count: 5000 });
  });

  it("pages through a tie group larger than one page", async () => {
    const tags: Tag[] = [
      ...Array.from({ length: 50 }, (_, i) => ({ name: `t${i}`, count: 9000 - i })),
      ...Array.from({ length: 230 }, (_, i) => ({ name: `tie${i}`, count: 700 })),
      ...Array.from({ length: 40 }, (_, i) => ({ name: `low${i}`, count: 600 - i })),
    ];
    const { impl } = fakeApi(tags, 1000, false);
    const listed = await listPopularTags(createClient(impl, 0), 500);
    expect(listed).toHaveLength(320);
  });

  it("stops with a quota error instead of looping", async () => {
    const tags = Array.from({ length: 500 }, (_, i) => ({ name: `t${i}`, count: 5000 - i }));
    const { impl } = fakeApi(tags, 8);
    await expect(listPopularTags(createClient(impl, 0), 500)).rejects.toBeInstanceOf(QuotaExhausted);
  });
});
