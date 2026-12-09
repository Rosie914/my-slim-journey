# V21 dual-version hardening
- Confirmed original web sync preview 9c6241562fa6154cbbad391e89367e9a41f2e85b READY on Vercel; production still 439e4c7f3e1f1df6d4952beb23d77111dae389c3 before this update. No promotion.
- Wheel corrects invalid boundary selection to 1 or 1440 minutes on screen and in the hidden form field. Invalid pure arguments return 30. Tests exercise exact source against an in-memory DOM fixture, not actual Safari.
- Activity writes now require returned row ID; editing preserves original logged_at. Reserved Apple summary names rejected; delete locked against repeated writes, refresh frequent choices on deletion. Meal row avoids duplicate eaten state label; removes confirmed deleted meal from in-memory list.
- 22 fixture assertions passed; three JS syntax checks passed with imports excluded. Actual Supabase writes, complete app/browser and iOS test remain outstanding. No production mutation.
