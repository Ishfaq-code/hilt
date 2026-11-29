.PHONY: up down build logs ps restart seed test clean

up:
	docker compose up --build

build:
	docker compose build

down:
	docker compose down

logs:
	docker compose logs -f

ps:
	docker compose ps

restart:
	docker compose restart

seed:
	docker compose run --rm backend npm run seed

test:
	docker compose up -d --wait mongodb
	docker compose run --rm --no-deps --build -e HILT_TEST_MONGODB_URI=mongodb://mongodb:27017 backend npm test

clean:
	docker compose down --volumes
