import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ChevronDown,
  Code2,
  Database,
  ExternalLink,
  FileText,
  Film,
  HardDrive,
  Home,
  Lock,
  Scale,
  ServerOff,
  ShieldAlert,
  Trash2,
  UserCheck,
} from 'lucide-react';

const QUICK_NAV = [
  { id: 'overview', label: 'Tổng quan' },
  { id: 'disclaimer', label: 'Miễn trừ trách nhiệm' },
  { id: 'third-party', label: 'Nguồn bên thứ 3' },
  { id: 'dmca', label: 'Bản quyền & DMCA' },
  { id: 'privacy', label: 'Quyền riêng tư' },
  { id: 'terms', label: 'Điều khoản sử dụng' },
];

const SUMMARY_CARDS = [
  {
    icon: Code2,
    title: 'Dự án cá nhân phi lợi nhuận',
    desc: 'Không thu phí, không bán gói thành viên, không chèn quảng cáo thương mại hay kinh doanh nội dung.',
  },
  {
    icon: ServerOff,
    title: 'Không lưu trữ tệp video',
    desc: '0 tệp phim, 0 phụ đề và 0 luồng media được lưu trữ hay mã hóa trên máy chủ của VXPHIM.',
  },
  {
    icon: Database,
    title: '100% dữ liệu bên thứ ba',
    desc: 'Toàn bộ thông tin phim, hình ảnh và liên kết phát được truy vấn tức thời từ API công khai bên ngoài.',
  },
  {
    icon: Lock,
    title: 'Không thu thập dữ liệu cá nhân',
    desc: 'Không yêu cầu đăng ký tài khoản; danh sách yêu thích & tiến độ xem lưu hoàn toàn ở trình duyệt của bạn.',
  },
];

const FAQ_ITEMS = [
  {
    q: 'VXPHIM có lưu trữ phim hoặc phụ đề trên máy chủ riêng không?',
    a: 'Không. VXPHIM chỉ là giao diện web (frontend + lớp proxy định tuyến API) hoạt động như một công cụ hiển thị thông tin. Mọi hình ảnh, dữ liệu phim và tệp phát video (.m3u8, .ts hoặc embed player) đều nằm trên hạ tầng của bên thứ ba độc lập.',
  },
  {
    q: 'Nếu phát hiện nội dung vi phạm bản quyền thì xử lý thế nào?',
    a: 'Vì VXPHIM không sở hữu hay lưu trữ tệp gốc, việc gỡ bỏ vĩnh viễn cần thực hiện tại nhà cung cấp nguồn dữ liệu gốc bên thứ ba. Tuy nhiên, đối với bất kỳ yêu cầu hợp lệ nào chỉ rõ đường dẫn hiển thị trên giao diện demo này, quản trị viên sẽ ẩn hoặc loại bỏ tham chiếu đó trong thời gian sớm nhất.',
  },
  {
    q: 'Trang web có thu thập thông tin cá nhân hay lịch sử xem lên server không?',
    a: 'Không. VXPHIM không có hệ thống tài khoản, không lưu IP người xem vào cơ sở dữ liệu và không sử dụng cookie quảng cáo. Danh sách phim đã lưu, lịch sử tìm kiếm và tiến độ xem tiếp được lưu cục bộ trong localStorage của chính trình duyệt bạn đang sử dụng.',
  },
  {
    q: 'Tại sao một số phim có thể tải chậm, thay đổi chất lượng hoặc tạm gián đoạn?',
    a: 'Do nguồn phát phụ thuộc hoàn toàn vào máy chủ CDN công khai của bên thứ ba nên tốc độ tải, độ phân giải (720p/1080p) và tính khả dụng của từng tập phim có thể thay đổi bất kỳ lúc nào mà VXPHIM không thể can thiệp.',
  },
];

export function PolicyPage() {
  const location = useLocation();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [clearedLocal, setClearedLocal] = useState(false);

  useEffect(() => {
    if (!location.hash) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const id = location.hash.replace('#', '');
    const target = document.getElementById(id);
    if (target) {
      const y = target.getBoundingClientRect().top + window.scrollY - 88;
      window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
    }
  }, [location.hash]);

  const scrollToSection = (id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    const y = target.getBoundingClientRect().top + window.scrollY - 88;
    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
  };

  const handleClearLocalData = () => {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (key && (key.startsWith('hhflix') || key.startsWith('vxphim'))) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((k) => window.localStorage.removeItem(k));
      setClearedLocal(true);
      window.setTimeout(() => setClearedLocal(false), 4000);
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <main className="min-h-screen bg-[#070B12] vx-ambient-mesh pt-24 pb-16 text-neutral-200">
      <div className="mx-auto max-w-[1180px] px-4 sm:px-8 lg:px-10 space-y-10">
        {/* Hero Banner */}
        <section
          id="overview"
          className="relative overflow-hidden rounded-2xl border border-cyan-400/20 bg-gradient-to-br from-[#0D1A2B] via-[#0B1320] to-[#070B12] p-6 sm:p-10 shadow-[0_24px_60px_rgba(0,0,0,0.75)]"
        >
          <div className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-cyan-500/15 blur-3xl" />

          <div className="relative space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300">
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>Dự án cá nhân • Phi thương mại</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white">
              Chính sách &amp; Miễn trừ trách nhiệm
            </h1>

            <p className="max-w-3xl text-sm sm:text-base leading-relaxed text-neutral-300">
              <strong className="text-white">VXPHIM</strong> là sản phẩm demo kỹ thuật cá nhân được xây dựng nhằm mục đích học tập, thử nghiệm giao diện web hiện đại (React, TypeScript, Tailwind CSS, PWA &amp; HLS Player). Trang web hoạt động hoàn toàn phi lợi nhuận và{' '}
              <strong className="text-white">
                không sở hữu, không lưu trữ, không đăng tải bất kỳ dữ liệu phim hay tệp video nào
              </strong>
              . Toàn bộ thông tin và luồng phát hiển thị trên website được tổng hợp tự động từ các API công khai của bên thứ ba.
            </p>

            {/* Quick Section Navigation Pills */}
            <div className="flex flex-wrap gap-2 pt-2">
              {QUICK_NAV.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className="rounded-full border border-cyan-400/20 bg-white/5 px-3.5 py-1.5 text-xs font-semibold text-neutral-200 transition-colors hover:border-emerald-400/60 hover:bg-emerald-500/15 hover:text-white cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* 4-Card Summary Strip */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {SUMMARY_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className="rounded-xl border border-cyan-400/15 bg-[#0B1320] p-5 transition-colors hover:border-cyan-400/40"
              >
                <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500/20 to-cyan-500/20 text-cyan-300">
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="text-sm font-bold text-white">{card.title}</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-neutral-400">{card.desc}</p>
              </div>
            );
          })}
        </section>

        {/* Detailed Legal Sections */}
        <div className="space-y-6">
          <section
            id="disclaimer"
            className="rounded-xl border border-cyan-400/15 bg-[#0B1320] p-6 sm:p-7 space-y-3"
          >
            <div className="flex items-center gap-2.5 text-white">
              <Scale className="h-5 w-5 text-cyan-400" />
              <h2 className="text-lg sm:text-xl font-bold">
                1. Mục đích dự án &amp; Tuyên bố miễn trừ trách nhiệm chung
              </h2>
            </div>
            <div className="space-y-2.5 text-sm leading-relaxed text-neutral-300">
              <p>
                VXPHIM được phát triển bởi cá nhân với tư cách là một dự án nghiên cứu giao diện người dùng (UI/UX) và tối ưu hóa trải nghiệm phát video trên trình duyệt. Website không đại diện cho bất kỳ tổ chức phát hành, hãng phim, đài truyền hình hay nền tảng thương mại nào.
              </p>
              <p>
                Toàn bộ nội dung, mô tả phim, áp phích, điểm đánh giá, phụ đề và luồng video được cung cấp theo nguyên trạng (<em className="text-neutral-200">"AS IS"</em>). Tác giả dự án không đưa ra bất kỳ bảo đảm nào về tính chính xác, đầy đủ, độ ổn định đường truyền hay tính sẵn có lâu dài của nội dung. Người dùng tự chịu trách nhiệm hoàn toàn khi truy cập và sử dụng thông tin hiển thị trên trang.
              </p>
            </div>
          </section>

          <section
            id="third-party"
            className="rounded-xl border border-cyan-400/15 bg-[#0B1320] p-6 sm:p-7 space-y-3"
          >
            <div className="flex items-center gap-2.5 text-white">
              <ExternalLink className="h-5 w-5 text-cyan-400" />
              <h2 className="text-lg sm:text-xl font-bold">
                2. Nguồn dữ liệu bên thứ ba (Third-Party API &amp; CDN)
              </h2>
            </div>
            <div className="space-y-2.5 text-sm leading-relaxed text-neutral-300">
              <p>
                Dữ liệu danh mục phim, hình ảnh minh họa và đường dẫn phát (<code className="rounded bg-white/10 px-1.5 py-0.5 text-xs text-neutral-200">.m3u8</code> / embed player) không thuộc quyền sở hữu của VXPHIM mà được gọi động từ các nguồn API công khai của bên thứ ba.
              </p>
              <ul className="list-disc space-y-1.5 pl-5 text-neutral-300">
                <li>
                  Máy chủ của VXPHIM không tải về, không lưu trữ bản sao, không chuyển mã (transcode) và không phân phối lại tệp video gốc.
                </li>
                <li>
                  Mọi luồng video khi phát sẽ kết nối trực tiếp từ trình duyệt của bạn tới máy chủ CDN của bên cung cấp thứ ba độc lập.
                </li>
                <li>
                  VXPHIM không kiểm soát nội dung, chất lượng bản dịch, độ phân giải gốc hoặc chính sách hoạt động của các máy chủ bên ngoài này.
                </li>
              </ul>
            </div>
          </section>

          <section
            id="dmca"
            className="rounded-xl border border-cyan-400/15 bg-[#0B1320] p-6 sm:p-7 space-y-3"
          >
            <div className="flex items-center gap-2.5 text-white">
              <FileText className="h-5 w-5 text-cyan-400" />
              <h2 className="text-lg sm:text-xl font-bold">
                3. Quyền sở hữu trí tuệ &amp; Khiếu nại bản quyền (DMCA)
              </h2>
            </div>
            <div className="space-y-2.5 text-sm leading-relaxed text-neutral-300">
              <p>
                VXPHIM tôn trọng quyền sở hữu trí tuệ của các nhà sản xuất, đơn vị phát hành và chủ sở hữu bản quyền. Chúng tôi luôn khuyến khích người xem ủng hộ tác phẩm qua các nền tảng phát hành chính thức có bản quyền.
              </p>
              <p>
                Vì VXPHIM không lưu trữ bất kỳ tệp đa phương tiện nào trên hệ thống của mình, việc gỡ bỏ vĩnh viễn tệp gốc cần được gửi trực tiếp tới nhà cung cấp lưu trữ/CDN bên thứ ba đang chứa tệp đó. Nếu bạn là chủ sở hữu bản quyền hợp pháp và mong muốn ẩn liên kết tham chiếu hiển thị trên giao diện demo này, vui lòng gửi thông báo kèm bằng chứng xác minh quyền sở hữu và đường dẫn cụ thể — chúng tôi sẽ tiếp nhận và chặn hiển thị liên kết đó trên giao diện trong thời gian sớm nhất.
              </p>
            </div>
          </section>

          <section
            id="privacy"
            className="rounded-xl border border-cyan-400/15 bg-[#0B1320] p-6 sm:p-7 space-y-4"
          >
            <div className="flex items-center gap-2.5 text-white">
              <HardDrive className="h-5 w-5 text-cyan-400" />
              <h2 className="text-lg sm:text-xl font-bold">
                4. Quyền riêng tư &amp; Lưu trữ cục bộ trên trình duyệt
              </h2>
            </div>
            <div className="space-y-2.5 text-sm leading-relaxed text-neutral-300">
              <p>
                Website không yêu cầu đăng nhập, không thu thập email, số điện thoại, thông tin thanh toán hay dữ liệu định danh cá nhân. Mọi tùy chọn cá nhân hóa đều được lưu trực tiếp trong <code className="rounded bg-white/10 px-1.5 py-0.5 text-xs text-neutral-200">localStorage</code> trên thiết bị của bạn:
              </p>
              <ul className="list-disc space-y-1 pl-5 text-xs sm:text-sm text-neutral-300">
                <li>Danh sách phim yêu thích (My List)</li>
                <li>Tiến độ xem tiếp theo tập phim (Continue Watching)</li>
                <li>Từ khóa tìm kiếm gần đây &amp; chế độ hiển thị hình ảnh (HD+ / Cinema / Gốc)</li>
              </ul>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleClearLocalData}
                className="inline-flex items-center gap-2 rounded-lg border border-cyan-400/25 bg-white/5 px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-emerald-400 hover:bg-emerald-500/15 cursor-pointer"
              >
                <Trash2 className="h-4 w-4 text-cyan-400" />
                <span>Xóa toàn bộ dữ liệu lưu tạm trên trình duyệt</span>
              </button>
              {clearedLocal && (
                <span className="text-xs font-semibold text-emerald-400">
                  Đã xóa sạch dữ liệu lưu cục bộ trên trình duyệt này.
                </span>
              )}
            </div>
          </section>

          <section
            id="terms"
            className="rounded-xl border border-cyan-400/15 bg-[#0B1320] p-6 sm:p-7 space-y-3"
          >
            <div className="flex items-center gap-2.5 text-white">
              <UserCheck className="h-5 w-5 text-cyan-400" />
              <h2 className="text-lg sm:text-xl font-bold">
                5. Điều khoản sử dụng &amp; Trách nhiệm người dùng
              </h2>
            </div>
            <div className="space-y-2 text-sm leading-relaxed text-neutral-300">
              <p>Khi tiếp tục truy cập và sử dụng giao diện demo VXPHIM, bạn đồng ý rằng:</p>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>
                  Bạn hiểu rõ đây là dự án cá nhân phi thương mại và dữ liệu hiển thị đến từ bên thứ ba độc lập.
                </li>
                <li>
                  Bạn có trách nhiệm tuân thủ các quy định pháp luật và quy định về bản quyền sở hữu trí tuệ tại quốc gia hoặc khu vực nơi bạn sinh sống.
                </li>
                <li>
                  Không sử dụng công cụ tự động (bot/crawler) để gây quá tải API proxy hoặc khai thác thương mại trái phép từ giao diện dự án này.
                </li>
              </ul>
            </div>
          </section>
        </div>

        {/* Interactive FAQ Accordion */}
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-white">Câu hỏi thường gặp</h2>
          <div className="space-y-2.5">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={item.q}
                  className="overflow-hidden rounded-xl border border-cyan-400/15 bg-[#0B1320]"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-white transition-colors hover:bg-white/5 cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-neutral-400 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-cyan-300' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="border-t border-cyan-400/15 px-5 py-4 text-xs sm:text-sm leading-relaxed text-neutral-300 animate-fadeIn">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Bottom CTA & Stamp */}
        <section className="flex flex-col gap-4 rounded-xl border border-cyan-400/15 bg-[#0B1320] p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
              Cập nhật lần cuối: 07/12/2026
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              VXPHIM Personal Demo • Không lưu trữ dữ liệu • Nguồn bên thứ ba
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 px-5 py-2 text-xs font-extrabold text-slate-950 transition-transform hover:scale-105"
            >
              <Home className="h-4 w-4" />
              <span>Về Trang chủ</span>
            </Link>
            <Link
              to="/browse"
              className="inline-flex items-center gap-2 rounded-full border border-cyan-400/25 bg-white/10 px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <Film className="h-4 w-4" />
              <span>Khám phá Kho phim</span>
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
