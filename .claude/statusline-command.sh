#!/bin/bash

INPUT=$(cat)
MODEL=$(echo "$INPUT" | jq -r '.model.display_name // "Claude"')
CWD=$(echo "$INPUT" | jq -r '.workspace.current_dir // .cwd')
DIR=$(basename "$CWD")
BRANCH=$(cd "$CWD" 2>/dev/null && git branch --show-current 2>/dev/null)

printf '\033[1m%s\033[0m in \033[36m%s\033[0m' "$MODEL" "$DIR"
[ -n "$BRANCH" ] && printf ' on \033[33m⎇ %s\033[0m' "$BRANCH"

echo
