import Image from "next/image";
import Link from "next/link";
import { Badge } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { categories } from "@/components/home/categories";
import { listPublicCategories } from "@/server/services/public-item-service";

const steps = [
  {
    icon: "search" as const,
    title: "Chọn thiết bị",
    text: "Tìm trong danh sách tin hoặc chọn một danh mục phù hợp với kế hoạch.",
  },
  {
    icon: "shield" as const,
    title: "Xem giá và tiền cọc",
    text: "Kiểm tra giá theo ngày, mức cọc và những ngày thiết bị còn trống.",
  },
  {
    icon: "calendar" as const,
    title: "Gửi yêu cầu thuê",
    text: "Chọn ngày nhận, ngày trả rồi gửi yêu cầu từ trang chi tiết thiết bị.",
  },
  {
    icon: "check" as const,
    title: "Theo dõi quyết định",
    text: "Xem trạng thái yêu cầu trong Đơn thuê khi chủ thiết bị phản hồi.",
  },
];

const futureFeatures = [
  {
    title: "Biên bản giao nhận",
    description: "Ghi tình trạng khi nhận và trả thiết bị.",
  },
  {
    title: "Đối soát tiền cọc",
    description: "Theo dõi khoản cọc được hoàn lại.",
  },
  {
    title: "Khiếu nại",
    description: "Gửi vấn đề phát sinh để được xử lý.",
  },
];

// Đối chiếu bằng TÊN danh mục chứ không hardcode id vì id phụ thuộc dữ liệu seed.
const categoryNameByEditorialId: Record<
  (typeof categories)[number]["id"],
  string
> = {
  camera: "Máy ảnh & Quay phim",
  outdoor: "Cắm trại & Ngoài trời",
  tools: "Dụng cụ & Sửa chữa",
};

// Trang chủ vẫn hiển thị liên kết danh mục nếu dịch vụ danh mục tạm lỗi.
async function loadPublicCategories() {
  try {
    return await listPublicCategories();
  } catch {
    return [];
  }
}

function listingHrefForCategory(
  selected: (typeof categories)[number],
  dbCategories: { id: number; name: string }[],
): string {
  const categoryName = categoryNameByEditorialId[selected.id];
  const dbCategory = dbCategories.find((item) => item.name === categoryName);
  return dbCategory
    ? `/items?categoryId=${dbCategory.id}`
    : `/items?q=${encodeURIComponent(selected.name)}`;
}

export default async function Home() {
  const dbCategories = await loadPublicCategories();

  return (
    <div className="page-width home-page">
      <section className="hero" aria-labelledby="home-heading">
        <div className="hero-copy">
          <h1 id="home-heading">
            Thuê thiết bị,
            <br />
            đừng mua hẳn.
          </h1>
          <p>
            Một chuyến đi. Một thước phim. Một dự án nhỏ. Có đồ bạn cần, mà
            không cần mua tất cả.
          </p>
          <Link className="action-link action-primary" href="/items">
            Khám phá thiết bị
            <Icon name="arrow" size={18} />
          </Link>
        </div>
        <div className="hero-photo">
          <Image
            src="/images/camera.jpg"
            alt="Máy ảnh và ống kính cho những kế hoạch sáng tạo"
            fill
            priority
            sizes="(max-width: 700px) 100vw, 55vw"
          />
        </div>
      </section>

      <section
        className="category-section"
        id="danh-muc"
        aria-labelledby="category-heading"
      >
        <div className="section-heading">
          <h2 id="category-heading">Thiết bị cho mọi kế hoạch</h2>
        </div>
        <div className="category-grid">
          {categories.map((item) => (
            <Link
              className={"category-card category-" + item.id}
              key={item.id}
              href={listingHrefForCategory(item, dbCategories)}
              aria-labelledby={`category-${item.id}`}
            >
              <span className="category-photo">
                <Image
                  src={item.image}
                  alt=""
                  fill
                  sizes="(max-width: 700px) 100vw, 33vw"
                />
              </span>
              <span className="category-copy">
                <strong id={`category-${item.id}`}>{item.name}</strong>
                <Icon name="arrow" size={18} />
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section
        className="how-section"
        id="cach-hoat-dong"
        aria-labelledby="how-heading"
      >
        <div className="section-heading">
          <h2 id="how-heading">Cách thuê thiết bị</h2>
        </div>
        <ol className="steps-grid">
          {steps.map((step, index) => (
            <li className="step" key={step.title}>
              <div className="step-top">
                <span className="step-icon">
                  <Icon name={step.icon} size={22} />
                </span>
                <span className="step-number" aria-hidden="true">
                  0{index + 1}
                </span>
              </div>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>

        <div className="deposit-note" id="tien-coc">
          <Icon name="shield" size={28} />
          <div>
            <h3>Tiền cọc rõ ràng trước khi gửi yêu cầu</h3>
            <p>
              Hãy xem kỹ mức cọc và giá theo ngày trên mỗi tin cho thuê trước
              khi chọn ngày và gửi yêu cầu cho chủ thiết bị.
            </p>
          </div>
        </div>

        <section
          className="future-guide"
          aria-labelledby="future-guide-heading"
        >
          <h3 id="future-guide-heading">Các bước tiếp theo của GearLoop</h3>
          <ul>
            {futureFeatures.map((feature) => (
              <li key={feature.title}>
                <div>
                  <h4>{feature.title}</h4>
                  <p>{feature.description}</p>
                </div>
                <Badge size="sm" lang="en">
                  Coming soon
                </Badge>
              </li>
            ))}
          </ul>
        </section>
      </section>
    </div>
  );
}
