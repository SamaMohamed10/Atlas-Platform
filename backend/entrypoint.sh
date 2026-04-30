#!/bin/sh
set -e

RUN_MIGRATIONS="${RUN_MIGRATIONS:-1}"
if [ "$RUN_MIGRATIONS" != "0" ] && [ "$RUN_MIGRATIONS" != "false" ] && [ "$RUN_MIGRATIONS" != "no" ]; then
	alembic upgrade head
fi

exec "$@"
