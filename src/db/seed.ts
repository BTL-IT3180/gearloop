/**
 * Seed dữ liệu mẫu GearLoop (GL-109).
 * Có booking/ledger/audit: bỏ qua và exit 0, không xóa dữ liệu nghiệp vụ.
 * Chưa có nghiệp vụ: wipe + seed trong một transaction, rollback nếu có lỗi.
 * Mật khẩu mọi tài khoản demo: demo123 (hash bcrypt — ADR-002).
 */
import { Prisma, PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();
const DEMO_PASSWORD = "demo123";
const CALENDAR_DAYS_AHEAD = 60;

/** Ngày theo UTC, tránh lệch múi giờ khi so với @db.Date. */
function dayFromToday(offsetDays: number): Date {
  const now = new Date();
  const d = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d;
}

async function wipe(tx: Prisma.TransactionClient) {
  // Thứ tự xoá: bảng con → bảng cha.
  await tx.notification.deleteMany();
  await tx.damageClaim.deleteMany();
  await tx.conditionPhotoUpload.deleteMany();
  await tx.conditionReportEntry.deleteMany();
  await tx.conditionReport.deleteMany();
  await tx.review.deleteMany();
  await tx.calendarDay.deleteMany();
  await tx.rentalVoucher.deleteMany();
  await tx.booking.deleteMany();
  await tx.itemPickupPoint.deleteMany();
  await tx.rateTier.deleteMany();
  await tx.depositPolicy.deleteMany();
  await tx.itemPhoto.deleteMany();
  await tx.item.deleteMany();
  await tx.pickupPoint.deleteMany();
  await tx.checklistTemplateItem.deleteMany();
  await tx.category.deleteMany();
  await tx.user.deleteMany();
  await tx.policySetting.deleteMany();
}

async function seed(tx: Prisma.TransactionClient) {
  console.log("→ Xoá dữ liệu cũ ...");
  await wipe(tx);

  console.log("→ Tạo PolicySetting ...");
  await tx.policySetting.createMany({
    data: [
      {
        key: "claim_window_hours",
        value: "48",
        note: "Sau 48h kể từ RETURNED mà không có claim → hệ thống tự nhả cọc",
      },
      {
        key: "deposit_cap_percent",
        value: "50",
        note: "% tối đa của giá trị thay thế mà DepositPolicy được đặt",
      },
      {
        key: "suspension_threshold",
        value: "3",
        note: "Số lần vi phạm trong 30 ngày trước khi tự khoá tài khoản",
      },
    ],
  });

  const hash = bcrypt.hashSync(DEMO_PASSWORD, 10);
  console.log("→ Tạo users (mật khẩu demo: demo123) ...");
  const admin = await tx.user.create({
    data: {
      email: "admin@gearloop.local",
      passwordHash: hash,
      fullName: "Quản trị viên",
      role: "ADMIN",
    },
  });
  const mai = await tx.user.create({
    data: {
      email: "mai@gearloop.local",
      passwordHash: hash,
      fullName: "Mai — máy ảnh",
      role: "OWNER",
    },
  });
  const lan = await tx.user.create({
    data: {
      email: "lan@gearloop.local",
      passwordHash: hash,
      fullName: "Lan — đồ cắm trại",
      role: "OWNER",
    },
  });
  for (const [email, name] of [
    ["an@gearloop.local", "Nguyễn Văn An"],
    ["linh@gearloop.local", "Trần Thị Linh"],
    ["huy@gearloop.local", "Lê Văn Huy"],
  ] as const) {
    await tx.user.create({
      data: { email, passwordHash: hash, fullName: name, role: "RENTER" },
    });
  }

  console.log("→ Tạo categories + checklist ...");
  const camera = await tx.category.create({
    data: {
      name: "Máy ảnh & Quay phim",
      description: "Body, lens, máy quay, phụ kiện ánh sáng",
      checklistItems: {
        create: [
          { label: "Cảm biến không bụi bẩn" },
          { label: "Ống kính rõ nét, không nứt" },
          { label: "Pin và sạc đầy đủ" },
          { label: "Nút bấm/đuôi xoáy hoạt động" },
          { label: "Tình trạng vỏ ngoài" },
        ],
      },
    },
  });
  const tools = await tx.category.create({
    data: {
      name: "Dụng cụ & Sửa chữa",
      description: "Máy khoan, cầm tay, thang, dụng cụ sửa nhà",
      checklistItems: {
        create: [
          { label: "Pin giữ điện tốt" },
          { label: "Lưỡi/khuôn còn dùng được" },
          { label: "Dây điện và case đầy đủ" },
          { label: "Tình trạng vỏ ngoài" },
        ],
      },
    },
  });
  const outdoor = await tx.category.create({
    data: {
      name: "Cắm trại & Ngoài trời",
      description: "Lều, bếp, túi ngủ, đèn trại",
      checklistItems: {
        create: [
          { label: "Vải lều không rách" },
          { label: "Khóa kéo trơn" },
          { label: "Cột và cọc chắc chắn" },
          { label: "Không ẩm mốc, không mùi" },
        ],
      },
    },
  });

  console.log("→ Tạo điểm nhận đồ công khai (PickupPoint) ...");
  const bkParabol = await tx.pickupPoint.create({
    data: {
      name: "Cổng Parabol — ĐH Bách khoa Hà Nội",
      publicAddress: "Số 1 Đại Cồ Việt",
      district: "Hai Bà Trưng",
      city: "Hà Nội",
      note: "Gặp tại sảnh bảo vệ gần cổng Parabol",
      status: "ACTIVE",
      createdById: admin.id,
    },
  });
  const vincomBaTrieu = await tx.pickupPoint.create({
    data: {
      name: "Sảnh A — Vincom Center Bà Triệu",
      publicAddress: "191 Bà Triệu",
      district: "Hai Bà Trưng",
      city: "Hà Nội",
      note: "Gặp tại khu vực ghế chờ tầng 1 sảnh A",
      status: "ACTIVE",
      createdById: admin.id,
    },
  });
  const thongNhatPark = await tx.pickupPoint.create({
    data: {
      name: "Cổng chính — Công viên Thống Nhất",
      publicAddress: "354A Lê Duẩn",
      district: "Đống Đa",
      city: "Hà Nội",
      note: "Gặp tại khu vực bãi gửi xe máy cổng chính",
      status: "ACTIVE",
      createdById: admin.id,
    },
  });

  console.log("→ Tạo items + giá theo ngày + tiền cọc + lịch 60 ngày ...");
  type SeedItem = {
    owner: number;
    category: number;
    title: string;
    description: string;
    condition: string;
    replacement: number;
    depositPercent: number;
    tiers: { minDays: number; maxDays: number | null; price: number }[];
    photos: string[];
    pickupPointIds: number[];
  };
  const items: SeedItem[] = [
    {
      owner: mai.id,
      category: camera.id,
      title: "Máy ảnh Sony A7 III + lens 28-70mm",
      description:
        "Full-frame cho thuê theo ngày. Kèm 2 pin, sạc, thẻ 64GB, túi chống sốc.",
      condition: "Mới 98%, cảm biến sạch, màn hình và thấu kính không trầy xước.",
      replacement: 55_000_000,
      depositPercent: 35,
      tiers: [
        { minDays: 1, maxDays: 2, price: 250_000 },
        { minDays: 3, maxDays: 6, price: 200_000 },
        { minDays: 7, maxDays: null, price: 150_000 },
      ],
      photos: [
        "https://picsum.photos/seed/gearloop-sony-1/800/600",
        "https://picsum.photos/seed/gearloop-sony-2/800/600",
      ],
      pickupPointIds: [bkParabol.id, vincomBaTrieu.id],
    },
    {
      owner: mai.id,
      category: camera.id,
      title: "Máy quay DJI Osmo Pocket 3",
      description: "Gimbal cầm tay 4K, kèm pin sạc rời và túi đựng.",
      condition: "Mới 99%, trục gimbal chống rung ổn định, không va đập.",
      replacement: 28_000_000,
      depositPercent: 35,
      tiers: [
        { minDays: 1, maxDays: 2, price: 180_000 },
        { minDays: 3, maxDays: null, price: 150_000 },
      ],
      photos: ["https://picsum.photos/seed/gearloop-dji-1/800/600"],
      pickupPointIds: [bkParabol.id],
    },
    {
      owner: lan.id,
      category: outdoor.id,
      title: "Lều cắm trại 4 người",
      description: "Lều 2 lớp chống nước, kèm cọc và bạt lót.",
      condition: "Còn tốt 95%, vải lều sạch không rách, khóa kéo trơn.",
      replacement: 3_500_000,
      depositPercent: 30,
      tiers: [
        { minDays: 1, maxDays: 2, price: 120_000 },
        { minDays: 3, maxDays: null, price: 90_000 },
      ],
      photos: ["https://picsum.photos/seed/gearloop-tent-1/800/600"],
      pickupPointIds: [vincomBaTrieu.id, thongNhatPark.id],
    },
    {
      owner: lan.id,
      category: tools.id,
      title: "Bếp du lịch + bình gas mini",
      description: "Bếp ga cắm trại 2 đầu, kèm 2 bình gas rỗng.",
      condition: "Hoạt động ổn định, đánh lửa nhạy, vỏ ngoài xước nhẹ do sử dụng.",
      replacement: 1_200_000,
      depositPercent: 30,
      tiers: [
        { minDays: 1, maxDays: 3, price: 70_000 },
        { minDays: 4, maxDays: null, price: 60_000 },
      ],
      photos: ["https://picsum.photos/seed/gearloop-stove-1/800/600"],
      pickupPointIds: [thongNhatPark.id],
    },
  ];

  let dayCount = 0;
  for (const it of items) {
    const created = await tx.item.create({
      data: {
        ownerId: it.owner,
        categoryId: it.category,
        title: it.title,
        description: it.description,
        condition: it.condition,
        replacementValueVnd: it.replacement,
      },
    });
    await tx.itemPickupPoint.createMany({
      data: it.pickupPointIds.map((pickupPointId) => ({
        itemId: created.id,
        pickupPointId,
      })),
    });
    await tx.itemPhoto.createMany({
      data: it.photos.map((url, i) => ({
        itemId: created.id,
        url,
        isBaseline: i === 0,
      })),
    });
    await tx.rateTier.createMany({
      data: it.tiers.map((t) => ({
        itemId: created.id,
        minDays: t.minDays,
        maxDays: t.maxDays,
        pricePerDayVnd: t.price,
      })),
    });
    await tx.depositPolicy.create({
      data: { itemId: created.id, percent: it.depositPercent },
    });
    await tx.calendarDay.createMany({
      data: Array.from({ length: CALENDAR_DAYS_AHEAD }, (_, i) => ({
        itemId: created.id,
        date: dayFromToday(i),
        kind: "FREE" as const,
      })),
    });
    dayCount += CALENDAR_DAYS_AHEAD;
  }

  console.log(
    `\n✔ Seed xong: 6 users (1 admin, 2 owners, 3 renters), 3 categories, ` +
      `3 pickup points, ${items.length} items, ${dayCount} calendar days, 3 PolicySettings. ` +
      `Admin: ${admin.email} / demo123`,
  );
}

async function main() {
  await prisma.$transaction(async (tx) => {
    const [bookings, ledger, audits] = await Promise.all([
      tx.booking.count(), tx.depositLedger.count(), tx.auditLog.count(),
    ]);
    if (bookings > 0 || ledger > 0 || audits > 0) {
      console.log("Skip seed: existing booking/ledger/audit data is preserved.");
      return;
    }
    await seed(tx);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30_000 });
}

main()
  .catch((e) => {
    console.error("Seed thất bại:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
