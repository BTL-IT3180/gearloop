import { describe, expect, it } from "vitest";
import {
  clearCreateItemDraft,
  clearEditItemDraft,
  CREATE_ITEM_DRAFT_KEY,
  getEditItemDraftKey,
  isCreateItemDraftDirty,
  isEditItemDraftDirty,
  loadCreateItemDraft,
  loadEditItemDraft,
  saveCreateItemDraft,
  saveEditItemDraft,
  type CreateItemDraftData,
  type EditItemDraftData,
} from "../src/features/items/item-draft";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return [...store.keys()][index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

function createBaseline(): CreateItemDraftData {
  return {
    title: "",
    categoryId: "1",
    description: "",
    condition: "",
    pricePerDayVnd: "",
    replacementValueVnd: "",
    depositPercent: "30",
    photoUrls: [""],
    availabilityRanges: [{ startDate: "2026-12-21", endDate: "2026-12-27" }],
    pickupPointIds: [1],
  };
}

function editBaseline(): EditItemDraftData {
  return {
    title: "Sony A7 III",
    condition: "Mới 98%",
    description: "Máy ảnh kèm ống kính.",
    replacementValueVnd: "32000000",
    depositPercent: "30",
    tiers: [{ minDays: "1", maxDays: "", pricePerDayVnd: "350000" }],
    photosText: "/images/camera.jpg",
    availStart: "",
    availEnd: "",
    blockStart: "",
    blockEnd: "",
    pickupPointIds: [1, 2],
  };
}

describe("item-draft helpers (#435)", () => {
  it("nhận diện đúng trạng thái dirty của form đăng tin", () => {
    const baseline = createBaseline();
    expect(isCreateItemDraftDirty(baseline, baseline)).toBe(false);
    expect(
      isCreateItemDraftDirty(
        { ...baseline, title: "   ", pickupPointIds: [1] },
        baseline,
      ),
    ).toBe(false);
    expect(
      isCreateItemDraftDirty({ ...baseline, title: "Fujifilm X-T5" }, baseline),
    ).toBe(true);
    expect(
      isCreateItemDraftDirty(
        { ...baseline, photoUrls: ["", "https://example.com/a.jpg"] },
        baseline,
      ),
    ).toBe(true);
    expect(
      isCreateItemDraftDirty(
        {
          ...baseline,
          availabilityRanges: [{ startDate: "2026-12-22", endDate: "2026-12-27" }],
        },
        baseline,
      ),
    ).toBe(true);
    expect(
      isCreateItemDraftDirty({ ...baseline, pickupPointIds: [1, 2] }, baseline),
    ).toBe(true);
  });

  it("nhận diện đúng trạng thái dirty của form chỉnh sửa tin", () => {
    const baseline = editBaseline();
    expect(isEditItemDraftDirty(baseline, baseline)).toBe(false);
    expect(
      isEditItemDraftDirty({ ...baseline, pickupPointIds: [2, 1] }, baseline),
    ).toBe(false);
    expect(
      isEditItemDraftDirty({ ...baseline, availStart: "2026-12-28" }, baseline),
    ).toBe(true);
    expect(
      isEditItemDraftDirty(
        {
          ...baseline,
          tiers: [{ minDays: "1", maxDays: "3", pricePerDayVnd: "350000" }],
        },
        baseline,
      ),
    ).toBe(true);
    expect(
      isEditItemDraftDirty(
        { ...baseline, photosText: "/images/camera.jpg\n/images/lens.jpg" },
        baseline,
      ),
    ).toBe(true);
  });

  it("lưu, khôi phục và xóa nháp đăng tin qua Storage", () => {
    const storage = createMemoryStorage();
    const data = { ...createBaseline(), title: "Canon R6", pricePerDayVnd: "400000" };

    const saved = saveCreateItemDraft(data, storage);
    expect(saved?.version).toBe(1);
    expect(storage.getItem(CREATE_ITEM_DRAFT_KEY)).toBeTruthy();

    const loaded = loadCreateItemDraft(storage);
    expect(loaded?.data).toEqual(data);

    clearCreateItemDraft(storage);
    expect(loadCreateItemDraft(storage)).toBeNull();
  });

  it("lưu, khôi phục và xóa nháp chỉnh sửa theo từng itemId", () => {
    const storage = createMemoryStorage();
    const data = { ...editBaseline(), description: "Cập nhật mô tả nháp." };

    saveEditItemDraft(42, data, storage);
    expect(storage.getItem(getEditItemDraftKey(42))).toBeTruthy();
    expect(loadEditItemDraft(42, storage)?.data).toEqual(data);
    expect(loadEditItemDraft(99, storage)).toBeNull();

    clearEditItemDraft(42, storage);
    expect(loadEditItemDraft(42, storage)).toBeNull();
  });

  it("xử lý an toàn dữ liệu hỏng, sai version và lỗi Storage", () => {
    const storage = createMemoryStorage();
    storage.setItem(CREATE_ITEM_DRAFT_KEY, "{not-json");
    expect(loadCreateItemDraft(storage)).toBeNull();

    storage.setItem(
      CREATE_ITEM_DRAFT_KEY,
      JSON.stringify({ version: 2, savedAt: "2026-12-21T00:00:00.000Z", data: {} }),
    );
    expect(loadCreateItemDraft(storage)).toBeNull();

    const throwingStorage: Storage = {
      length: 0,
      clear() {
        throw new Error("QuotaExceededError");
      },
      getItem() {
        throw new Error("SecurityError");
      },
      key() {
        return null;
      },
      removeItem() {
        throw new Error("SecurityError");
      },
      setItem() {
        throw new Error("QuotaExceededError");
      },
    };

    expect(saveCreateItemDraft(createBaseline(), throwingStorage)).toBeNull();
    expect(loadCreateItemDraft(throwingStorage)).toBeNull();
    expect(() => clearCreateItemDraft(throwingStorage)).not.toThrow();
  });
});
