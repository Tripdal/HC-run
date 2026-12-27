#!/bin/bash
# tools/shots.sh name "query" [name "query"…]  – several lab screenshots, two at a time
cd "$(dirname "$0")/.."; W=${W:-1280}; H=${H:-720}
run() { timeout 110 node tools/lab.mjs "shots/$1.png" "$2" $W $H ${X:-0} > "shots/$1.log" 2>&1; grep -hE "ERR|error|ready" "shots/$1.log" | sed "s/^/$1: /"; }
while [ $# -gt 0 ]; do run "$1" "$2" & [ $# -gt 2 ] && run "$3" "$4" & wait; shift; shift; [ $# -gt 0 ] && shift && shift; done; true
