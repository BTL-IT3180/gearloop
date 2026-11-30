
# GearLoop — Môi trường phát triển local (E0-F1-T2)
# Yêu cầu: Docker Desktop, Node.js >= 20.12, npm, Make.
# Target test chạy được từ PowerShell/Git Bash; các target khác cần Git Bash.
#
# Lần đầu:       make setup (khởi tạo DB và dữ liệu mẫu)
# Hằng ngày:     make dev   (chạy ứng dụng, không xóa dữ liệu)
# Kiểm thử:      make test  (sử dụng database gearloop_test riêng)
#
# make setup bỏ qua seed nếu có booking/ledger/audit; nếu chưa có thì tạo lại mẫu.
# Chỉ sử dụng với database local có thể khởi tạo lại.

.PHONY: dev db setup down reset test

# Khởi động Next.js mà không tự động seed lại database
dev: db
	@test -f .env || cp .env.example .env
	@test -d node_modules || npm ci
	@if [ -d prisma/migrations ]; then \
		npx prisma migrate deploy; \
	else \
		npx prisma db push; \
	fi
	npm run dev

# Khởi động PostgreSQL và chờ container ở trạng thái healthy
db:
	docker compose up -d --wait db

# Khởi tạo database và nạp dữ liệu mẫu cho lần chạy đầu tiên
# Seed giữ dữ liệu nghiệp vụ; chỉ tái tạo mẫu khi chưa có booking/ledger/audit
setup: db
	@test -f .env || cp .env.example .env
	@test -d node_modules || npm ci
	@if [ -d prisma/migrations ]; then \
		npx prisma migrate deploy; \
	else \
		npx prisma db push; \
	fi
	npm run db:seed

# Dừng các container nhưng giữ nguyên dữ liệu trong Docker volume
down:
	docker compose down

# Đặt lại toàn bộ database local về trạng thái dữ liệu mẫu
# CẢNH BÁO: Xóa Docker volume chứa dữ liệu PostgreSQL
reset:
	docker compose down -v
	$(MAKE) setup

# Chạy kiểm thử với database gearloop_test riêng biệt
# CẢNH BÁO: Dữ liệu trong database kiểm thử có thể bị xóa khi seed
test: db
	node node_modules/tsx/dist/cli.mjs scripts/prepare-test-db.ts
	npm test
