up:
	docker compose up -d --build

down:
	docker compose down

reset:
	docker compose down -v && docker compose up -d --build

logs:
	docker compose logs -f api

seed:
	docker compose exec api node dist/seed/seed.js

psql:
	docker compose exec db psql -U erp -d erp_db

test:
	node tests/api.e2e.mjs

backup:
	./scripts/backup.sh
