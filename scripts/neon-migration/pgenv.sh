# Sets PGHOST/PGPORT/PGUSER/PGPASSWORD/PGDATABASE from $SUPABASE_DB_URL, so
# the password may contain any symbol (an @ or ! would break a normal link).
# Splits at the LAST @, since host names never contain one. Square brackets
# left around the password from Supabase's [YOUR-PASSWORD] are removed.
u="${SUPABASE_DB_URL#postgresql://}"; u="${u#postgres://}"
creds="${u%@*}"; rest="${u##*@}"
export PGUSER="${creds%%:*}"
pw="${creds#*:}"
case "$pw" in \[*\]) pw="${pw#\[}"; pw="${pw%\]}";; esac
export PGPASSWORD="$pw"
hp="${rest%%/*}"; export PGHOST="${hp%%:*}"; export PGPORT="${hp##*:}"
db="${rest#*/}"; export PGDATABASE="${db%%\?*}"
export PGSSLMODE=require
