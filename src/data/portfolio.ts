export interface WordmarkGlyph {
  readonly letter: string;
  readonly delay: string;
  readonly uri: string;
}

export const SITE_TITLE = 'takuma-ru — Portfolio';

export const ART_PREVIEW_DATA_URI =
  'data:image/webp;base64,UklGRpYBAABXRUJQVlA4IIoBAADwDACdASpIAIAAPrVSoUynNbGoJzOcorAWiUDfHPIgBQ/79aBU7Up+7OBZ390X4C1SzfsESlpWbpHZsDVc4YP6jXoJH7Hm/tvy5tgAIAOadxNceOHcyuyWxLmC7SB2EcWU9tqNTSSUeEx75uTPRYoAAP7ow/OMH7oWXOVbsf6L/3wnmLzvyQBz/DiP4jHNsr7VMZS/Q3re8Bxq/Iuh1rISUwAILucHRox04G/PtYDkO2vOE1mvAIADWMy93bYb/AKnPyqF5gBXwUkpyBsxQgjthi0Q1feZc/w3Jy86kB73h/CqBfd7NTK1iLdbrkBl2CIr5Q8cq6tEljDkjAT8yZxN374PijV4z7lSL7sYxC7kScLJSSq4neTU63XNgi5Zeeu3crzwf5MdymZvsLtKRghMy2GOg9bW/vU7l7EpMDWrjP/EPWyV+UQTCIV/zl0qLR3hplsZYme2n8/DB0vnJ/FaOkSooF5g6Y113JoAldjGpUUq07fD1+5W1qjdFh3r8iU8NCxPlTIAgAAA';

export const WORDMARK_GLYPHS: readonly WordmarkGlyph[] = [
  {
    letter: 't',
    delay: '0ms',
    uri: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA3MzMuNDg0NCAxMDYuMDAwOTgiPjxwYXRoIHRyYW5zZm9ybT0idHJhbnNsYXRlKC04NzU3LjAwMDAwMDAwIC04OTQ2KSIgZD0iTTg3NjMuODM5OCA5MDUxLjg3MDFDODc2MC4wNjI1IDkwNTEuODcwMSA4NzU3IDkwNDguODk3NSA4NzU3IDkwNDUuMjMzNEw4NzU3IDg5NjYuMjk1OUM4NzU3IDg5NjIuNjMxOCA4NzYwLjA2MjUgODk1OS42NTkyIDg3NjMuODM5OCA4OTU5LjY1OTJMODc2Ny4zODA5IDg5NTkuNjU5MkM4NzcxLjE1ODIgODk1OS42NTkyIDg3NzQuMjIwNyA4OTYyLjYzMTggODc3NC4yMjA3IDg5NjYuMjk1OUw4Nzc0LjIyMDcgODk3NC45Mzc1Qzg3NzQuMjIwNyA4OTc4LjYwMzUgODc3Ny4yODMyIDg5ODEuNTc0MiA4NzgxLjA2MDUgODk4MS41NzQyTDg3ODUuODk4NCA4OTgxLjU3NDJDODc5MS44MzAxIDg5ODEuNTc0MiA4Nzk0Ljk0OTIgODk4OC4zOTg0IDg3OTAuOTY4OCA4OTkyLjY2Nkw4Nzg5LjgwNzYgODk5My45MDgyQzg3ODguNTExNyA4OTk1LjI5NTkgODc4Ni42Njg5IDg5OTYuMDg5OCA4Nzg0LjczODMgODk5Ni4wODk4TDg3ODEuMDYwNSA4OTk2LjA4OThDODc3Ny4yODMyIDg5OTYuMDg5OCA4Nzc0LjIyMDcgODk5OS4wNTY2IDg3NzQuMjIwNyA5MDAyLjcyNjZMODc3NC4yMjA3IDkwNDUuMjMzNEM4Nzc0LjIyMDcgOTA0OC44OTc1IDg3NzEuMTU4MiA5MDUxLjg3MDEgODc2Ny4zODA5IDkwNTEuODcwMUw4NzYzLjgzOTggOTA1MS44NzAxWiIgZmlsbC1ydWxlPSJldmVub2RkIi8+PC9zdmc+',
  },
  {
    letter: 'a',
    delay: '24ms',
    uri: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA3MzMuNDg0NCAxMDYuMDAwOTgiPjxwYXRoIHRyYW5zZm9ybT0idHJhbnNsYXRlKC04NzY0LjY2MDE1NjI1IC04OTQ2KSIgZD0iTTg4NTYuMDU1NyA5MDEyLjUyNTRDODg1Ni4wNTU3IDkwMDMuOTc1NiA4ODQ4Ljk0NTMgODk5Ny4wNDc5IDg4NDAuMTc1OCA4OTk3LjA0NzlDODgzOC4yODMyIDg5OTcuMDQ3OSA4ODM2LjQyNTggODk5Ny4zNzc5IDg4MzQuNjgxNiA4OTk4LjAwNjhDODgzMS4xMjg5IDg5OTkuMjg0MiA4ODI2Ljc3MzQgODk5OS40NjM5IDg4MjQuMDk5NiA4OTk2Ljg1NjRMODgyMi41MjM0IDg5OTUuMzE4NEM4ODE5Ljg2NTIgODk5Mi43MzE0IDg4MTkuODM2OSA4OTg4LjQ3MTcgODgyMyA4OTg2LjQ4OTNDODgyOC4wODQgODk4My4zMDI3IDg4MzQuMDM3MSA4OTgxLjU3NDIgODg0MC4xNzU4IDg5ODEuNTc0MkM4ODU3LjcxNTggODk4MS41NzQyIDg4NzEuOTMzNiA4OTk1LjQzMDcgODg3MS45MzM2IDkwMTIuNTI1NEw4ODcxLjkzMzYgOTA0NS4yMzM0Qzg4NzEuOTMzNiA5MDQ4Ljg5NzUgODg2OC44NzIxIDkwNTEuODcwMSA4ODY1LjA5NDcgOTA1MS44NzAxTDg4NTcuNjQwNiA5MDUxLjg3MDFDODg1Ni43NjQ2IDkwNTEuODcwMSA4ODU2LjA1NDcgOTA1MS4xNzg3IDg4NTYuMDU0NyA5MDUwLjMzMkM4ODU2LjA1NDcgOTA0OS4xMzU3IDg4NTQuNzAxMiA5MDQ4LjM4MzggODg1My41OTE4IDkwNDguOTA1M0M4ODUxLjI1NjggOTA1MC4wMDU5IDg4NDguNzY3NiA5MDUwLjgyNjIgODg0Ni4xNjYgOTA1MS4zMjQyQzg4NDIuOTAwNCA5MDUxLjk1NDEgODg0MC4xNzU4IDkwNDkuMjc3MyA4ODQwLjE3NTggOTA0Ni4wNDg4TDg4NDAuMTc1OCA5MDQxLjUwNTlDODg0MC4xNzU4IDkwMzguNDAxNCA4ODQyLjkzODUgOTAzNS45NzA3IDg4NDUuOTA2MiA5MDM0LjgxMjVDODg0OC45NzI3IDkwMzMuNjE2MiA4ODQ4LjkwNjIgOTAyOS42OTA0IDg4NDUuODMyIDkwMjguNTA4OEM4ODQ0LjA3NDIgOTAyNy44MzUgODg0Mi4xNjggOTAyNy40NjY4IDg4NDAuMTc1OCA5MDI3LjQ2NjhDODgzOC4zMzg5IDkwMjcuNDY2OCA4ODM2LjUzNTIgOTAyNy43ODUyIDg4MzQuODM2OSA5MDI4LjM5ODRDODgzMS4xOTgyIDkwMjkuNzA2MSA4ODI2LjcwOSA5MDI5Ljg5NzUgODgyNC4wMTg2IDkwMjcuMTg2NUw4ODIyLjI4MzIgOTAyNS40MzQ2Qzg4MTkuNzM0NCA5MDIyLjg2NTIgODgxOS42OTkyIDkwMTguNzI5NSA4ODIyLjczNDQgOTAxNi43MTY4Qzg4MjcuODc1IDkwMTMuMzExNSA4ODMzLjkzMTYgOTAxMS40NTYxIDg4NDAuMTc1OCA5MDExLjQ1NjFDODg0NC43ODkxIDkwMTEuNDU2MSA4ODQ5LjE3MzggOTAxMi40NDkyIDg4NTMuMTI5OSA5MDE0LjIzMjRDODg1NC40NTEyIDkwMTQuODI2MiA4ODU2LjA1NTcgOTAxMy45NDA0IDg4NTYuMDU1NyA5MDEyLjUyMTVMODg1Ni4wNTU3IDkwMTIuNTI1NFoiIGZpbGwtcnVsZT0iZXZlbm9kZCIvPjwvc3ZnPg==',
  },
  {
    letter: 'k',
    delay: '48ms',
    uri: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA3MzMuNDg0NCAxMDYuMDAwOTgiPjxwYXRoIHRyYW5zZm9ybT0idHJhbnNsYXRlKC04NzczLjQyMTg3NTAwIC04OTQ2KSIgZD0iTTg5NTEuNDYwOSA4OTgxLjU3NDJDODk1Ny4zOTI2IDg5ODEuNTc0MiA4OTYwLjUxMzcgODk4OC4zOTg0IDg5NTYuNTMxMiA4OTkyLjY2Nkw4OTU1LjM2OTEgODk5My45MDgyQzg5NTQuMDc0MiA4OTk1LjI5NTkgODk1Mi4yMzE0IDg5OTYuMDg5OCA4OTUwLjMwMDggODk5Ni4wODk4TDg5MjkuNDAyMyA4OTk2LjA4OThDODkyNS42MjUgODk5Ni4wODk4IDg5MjIuNTYyNSA4OTkzLjExODIgODkyMi41NjI1IDg5ODkuNDUzMUw4OTIyLjU2MjUgODk4OC4yMTA5Qzg5MjIuNTYyNSA4OTg0LjU0NTkgODkyNS42MjUgODk4MS41NzQyIDg5MjkuNDAyMyA4OTgxLjU3NDJMODk1MS40NjA5IDg5ODEuNTc0MlpNODkzNy4wMzcxIDkwMTAuNDE3Qzg5MzkuNDUwMiA5MDEwLjQxNyA4OTQxLjY4NTUgOTAxMS42NDc1IDg5NDIuOTE4IDkwMTMuNjYwMkw4OTYwLjE3OTcgOTA0MS44NDc3Qzg5NjIuODg4NyA5MDQ2LjI2NzYgODk1OS42MDE2IDkwNTEuODcwMSA4OTU0LjI5ODggOTA1MS44NzAxTDg5NTAuNDUwMiA5MDUxLjg3MDFDODk0OC4wMzcxIDkwNTEuODcwMSA4OTQ1LjgwMjcgOTA1MC42Mzg3IDg5NDQuNTcwMyA5MDQ4LjYyNkw4OTI3LjMwODYgOTAyMC40Mzg1Qzg5MjQuNTk5NiA5MDE2LjAxODYgODkyNy44ODQ4IDkwMTAuNDE3IDg5MzMuMTg4NSA5MDEwLjQxN0w4OTM3LjAzNzEgOTAxMC40MTdaTTg5MTEuMzQ3NyA4OTQ1Ljk5OUM4OTE1LjEyNSA4OTQ1Ljk5OSA4OTE4LjE4NzUgODk0OC45NzA3IDg5MTguMTg3NSA4OTUyLjYzNTdMODkxOC4xODc1IDkwNDUuMjMzNEM4OTE4LjE4NzUgOTA0OC44OTc1IDg5MTUuMTI1IDkwNTEuODcwMSA4OTExLjM0NzcgOTA1MS44NzAxTDg5MDcuNTM1MiA5MDUxLjg3MDFDODkwMy43NTc4IDkwNTEuODcwMSA4OTAwLjY5NTMgOTA0OC44OTc1IDg5MDAuNjk1MyA5MDQ1LjIzMzRMODkwMC42OTUzIDg5NTIuNjM1N0M4OTAwLjY5NTMgODk0OC45NzA3IDg5MDMuNzU3OCA4OTQ1Ljk5OSA4OTA3LjUzNTIgODk0NS45OTlMODkxMS4zNDc3IDg5NDUuOTk5WiIgZmlsbC1ydWxlPSJldmVub2RkIi8+PC9zdmc+',
  },
  {
    letter: 'u',
    delay: '72ms',
    uri: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA3MzMuNDg0NCAxMDYuMDAwOTgiPjxwYXRoIHRyYW5zZm9ybT0idHJhbnNsYXRlKC04NzgxLjYzODY3MTg4IC04OTQ2KSIgZD0iTTg5ODkuMzY2MiA5MDE4LjkyNzdMODk4OS4zNjYyIDg5ODguMjEwOUM4OTg5LjM2NjIgODk4NC41NDU5IDg5OTIuNDI4NyA4OTgxLjU3NDIgODk5Ni4yMDYxIDg5ODEuNTc0Mkw4OTk5Ljc0NzEgODk4MS41NzQyQzkwMDMuNTI0NCA4OTgxLjU3NDIgOTAwNi41ODU5IDg5ODQuNTQ1OSA5MDA2LjU4NjkgODk4OC4yMDhMOTAwNi41ODg5IDkwMTguOTI3N0M5MDA2LjU4ODkgOTAyNy41MzEyIDkwMTMuNTA3OCA5MDM0LjUwNTkgOTAyMi4wNDIgOTAzNC41MDU5QzkwMzAuNTc2MiA5MDM0LjUwNTkgOTAzNy40OTUxIDkwMjcuNTMxMiA5MDM3LjQ5NTEgOTAxOC45Mjc3QzkwMzcuNDk1MSA5MDE4LjkyNzcgOTAzNy40OTUxIDkwMTguOTI3NyA5MDM3LjQ5NzEgOTAxOC45Mjc3QzkwMzcuNDk3MSA5MDE4LjkyNzcgOTAzNy40OTkgOTAxOC45Mjc3IDkwMzcuNDk5IDkwMTguOTIzOEw5MDM3LjQ5OSA4OTg4LjIxMDlDOTAzNy40OTkgODk4NC41NDU5IDkwNDAuNTYxNSA4OTgxLjU3NDIgOTA0NC4zMzg5IDg5ODEuNTc0Mkw5MDQ3Ljg3NzkgODk4MS41NzQyQzkwNTEuNjU1MyA4OTgxLjU3NDIgOTA1NC43MTg4IDg5ODQuNTQ1OSA5MDU0LjcxODggODk4OC4yMTA5TDkwNTQuNzE4OCA5MDE4LjkyNzdDOTA1NC43MTg4IDkwMzcuMTIwMSA5MDQwLjA4ODkgOTA1MS44NzAxIDkwMjIuMDQyIDkwNTEuODcwMUM5MDAzLjk5NTEgOTA1MS44NzAxIDg5ODkuMzY2MiA5MDM3LjEyMDEgODk4OS4zNjYyIDkwMTguOTI3N1oiIGZpbGwtcnVsZT0iZXZlbm9kZCIvPjwvc3ZnPg==',
  },
  {
    letter: 'm',
    delay: '96ms',
    uri: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA3MzMuNDg0NCAxMDYuMDAwOTgiPjxwYXRoIHRyYW5zZm9ybT0idHJhbnNsYXRlKC04Nzg5Ljg4MTgzNTk0IC04OTQ2KSIgZD0iTTkwODIuOTYxOSA5MDE0LjUxOTVDOTA4Mi45NjE5IDg5OTYuMzI3MSA5MDk2Ljk5MDIgODk4MS41NzgxIDkxMTQuMjk2OSA4OTgxLjU3ODFDOTEyMC41MjU0IDg5ODEuNTc4MSA5MTI2LjMyNjIgODk4My40ODczIDkxMzEuMjA0MSA4OTg2Ljc4MTJDOTEzNC41OTA4IDg5ODkuMDY1NCA5MTM5LjM4NDggODk4OS4wNjU0IDkxNDIuNzY5NSA4OTg2Ljc4MTJDOTE0Ny42NDg0IDg5ODMuNDg3MyA5MTUzLjQ1MDIgODk4MS41NzgxIDkxNTkuNjc1OCA4OTgxLjU3ODFDOTE3Ni45ODI0IDg5ODEuNTc4MSA5MTkxLjAxMzcgODk5Ni4zMjcxIDkxOTEuMDEzNyA5MDE0LjUxOTVMOTE5MC45NTUxIDkwNDUuMjUyQzkxOTAuOTQ4MiA5MDQ4LjkwOTIgOTE4Ny44ODY3IDkwNTEuODc0IDkxODQuMTE1MiA5MDUxLjg3NEw5MTgwLjU2ODQgOTA1MS44NzRDOTE3Ni43ODgxIDkwNTEuODc0IDkxNzMuNzI1NiA5MDQ4Ljg5NzUgOTE3My43Mjk1IDkwNDUuMjMzNEw5MTczLjc2MTcgOTAxNC41MTk1QzkxNzMuNzYxNyA5MDA2LjM0MTggOTE2Ny40NTcgODk5OS43MTE5IDkxNTkuNjc2OCA4OTk5LjcxMTlDOTE1Mi4xOTkyIDg5OTkuNzExOSA5MTQ2LjA4MiA5MDA1LjgzODkgOTE0NS42MjExIDkwMTMuNTgwMUM5MTQ1LjYyNyA5MDEzLjgxMDUgOTE0NS41OTE4IDkwMzQuMzY3MiA5MTQ1LjU3NDIgOTA0NS4yNjM3QzkxNDUuNTY3NCA5MDQ4LjkyNDggOTE0Mi41MDY4IDkwNTEuODc0IDkxMzguNzM0NCA5MDUxLjg3NEw5MTM1LjE4MzYgOTA1MS44NzRDOTEzMS40MDQzIDkwNTEuODc0IDkxMjguMzQzOCA5MDQ4LjkxNyA5MTI4LjM0MzggOTA0NS4yNTJDOTEyOC4zNDU3IDkwMzQuMzUxNiA5MTI4LjM0ODYgOTAxMy44MTA1IDkxMjguMzU1NSA5MDEzLjU4MDFDOTEyNy44OTI2IDkwMDUuODM4OSA5MTIxLjc3NzMgODk5OS43MTE5IDkxMTQuMjk2OSA4OTk5LjcxMTlDOTEwNi41MTg2IDg5OTkuNzExOSA5MTAwLjIxMjkgOTAwNi4zNDE4IDkxMDAuMjEyOSA5MDE0LjUxOTVMOTEwMC4xODg1IDkwNDUuMjQ0MUM5MTAwLjE4NDYgOTA0OC45MDUzIDkwOTcuMTI0IDkwNTEuODc0IDkwOTMuMzQ4NiA5MDUxLjg3NEw5MDg5LjgwMjcgOTA1MS44NzRDOTA4Ni4wMjU0IDkwNTEuODc0IDkwODIuOTYxOSA5MDQ4LjkwMTQgOTA4Mi45NjE5IDkwNDUuMjM3M0w5MDgyLjk2MTkgOTAxNC41MTk1WiIgZmlsbC1ydWxlPSJldmVub2RkIi8+PC9zdmc+',
  },
  {
    letter: 'a',
    delay: '120ms',
    uri: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA3MzMuNDg0NCAxMDYuMDAwOTgiPjxwYXRoIHRyYW5zZm9ybT0idHJhbnNsYXRlKC04Nzk4LjYyNTk3NjU2IC04OTQ2KSIgZD0iTTkyNTUuNDAxNCA5MDEzLjU5MDhDOTI1NS40MDE0IDkwMDQuNzUxIDkyNDguMjkzIDg5OTcuNTg1IDkyMzkuNTIyNSA4OTk3LjU4NUM5MjM3LjY4NTUgODk5Ny41ODUgOTIzNS44ODE4IDg5OTcuOTAzMyA5MjM0LjE4MzYgODk5OC41MTY2QzkyMzAuNTQ0OSA4OTk5LjgyNDIgOTIyNi4wNTY2IDkwMDAuMDE1NiA5MjIzLjM2NzIgODk5Ny4zMDA4TDkyMjEuNjI4OSA4OTk1LjU1MjdDOTIxOS4wODExIDg5OTIuOTgzNCA5MjE5LjA0NDkgODk4OC44NDM4IDkyMjIuMDgwMSA4OTg2LjgzNUM5MjI3LjIyMjcgODk4My40MjY4IDkyMzMuMjc3MyA4OTgxLjU3NDIgOTIzOS41MjI1IDg5ODEuNTc0MkM5MjU3LjA2MzUgODk4MS41NzQyIDkyNzEuMjgyMiA4OTk1LjkxMDIgOTI3MS4yODIyIDkwMTMuNTkwOEw5MjcxLjI4MjIgOTA0NS4yMzM0QzkyNzEuMjgyMiA5MDQ4Ljg5NzUgOTI2OC4yMTg4IDkwNTEuODcwMSA5MjY0LjQ0MjQgOTA1MS44NzAxTDkyNTYuOTg4MyA5MDUxLjg3MDFDOTI1Ni4xMTEzIDkwNTEuODcwMSA5MjU1LjQwMTQgOTA1MS4xNzg3IDkyNTUuNDAxNCA5MDUwLjMzMkM5MjU1LjQwMTQgOTA0OS4xMzU3IDkyNTQuMDQ4OCA5MDQ4LjM4MzggOTI1Mi45Mzg1IDkwNDguOTA1M0M5MjUwLjYwMzUgOTA1MC4wMDU5IDkyNDguMTE1MiA5MDUwLjgyNjIgOTI0NS41MTI3IDkwNTEuMzI0MkM5MjQyLjI0NjEgOTA1MS45NTQxIDkyMzkuNTIyNSA5MDQ5LjI3NzMgOTIzOS41MjI1IDkwNDYuMDQ4OEw5MjM5LjUyMjUgOTA0MS41MDU5QzkyMzkuNTIyNSA5MDM4LjQwMTQgOTI0Mi4yODMyIDkwMzUuOTcwNyA5MjQ1LjI1MiA5MDM0LjgxMjVDOTI0OC4zMjAzIDkwMzMuNjE2MiA5MjQ4LjI1MjkgOTAyOS42OTA0IDkyNDUuMTc5NyA5MDI4LjUwODhDOTI0My40MjA5IDkwMjcuODM1IDkyNDEuNTEzNyA5MDI3LjQ2NjggOTIzOS41MjI1IDkwMjcuNDY2OEM5MjM3LjY4NTUgOTAyNy40NjY4IDkyMzUuODgxOCA5MDI3Ljc4NTIgOTIzNC4xODM2IDkwMjguMzk4NEM5MjMwLjU0NDkgOTAyOS43MDYxIDkyMjYuMDU2NiA5MDI5Ljg5NzUgOTIyMy4zNjUyIDkwMjcuMTg2NUw5MjIxLjYyODkgOTAyNS40MzQ2QzkyMTkuMDgxMSA5MDIyLjg2NTIgOTIxOS4wNDQ5IDkwMTguNzI5NSA5MjIyLjA4MDEgOTAxNi43MTY4QzkyMjcuMjIyNyA5MDEzLjMxMTUgOTIzMy4yNzczIDkwMTEuNDU2MSA5MjM5LjUyMjUgOTAxMS40NTYxQzkyNDQuNTIzNCA5MDExLjQ1NjEgOTI0OS4yNTU5IDkwMTIuNjIxMSA5MjUzLjQ2NDggOTAxNC42OTkyQzkyNTQuMzMyIDkwMTUuMTI4OSA5MjU1LjQwMTQgOTAxNC41MzgxIDkyNTUuNDAxNCA5MDEzLjU5MDhaIiBmaWxsLXJ1bGU9ImV2ZW5vZGQiLz48L3N2Zz4=',
  },
  {
    letter: '-',
    delay: '144ms',
    uri: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA3MzMuNDg0NCAxMDYuMDAwOTgiPjxwYXRoIHRyYW5zZm9ybT0idHJhbnNsYXRlKC04ODA3LjM2OTE0MDYyIC04OTQ2KSIgZD0iTTkzMjguOTI0OCA5MDA2LjYxODJDOTMzNC44NTc0IDkwMDYuNjE4MiA5MzM3Ljk3NTYgOTAxMy40NDI0IDkzMzMuOTkzMiA5MDE3LjcwOUw5MzMyLjgzNCA5MDE4Ljk1MTJDOTMzMS41MzYxIDkwMjAuMzQyOCA5MzI5LjY5NDMgOTAyMS4xMzI4IDkzMjcuNzYzNyA5MDIxLjEzMjhMOTMwNi44NjYyIDkwMjEuMTMyOEM5MzAzLjA4ODkgOTAyMS4xMzI4IDkzMDAuMDI1NCA5MDE4LjE2MjEgOTMwMC4wMjU0IDkwMTQuNDk2MUw5MzAwLjAyNTQgOTAxMy4yNTM5QzkzMDAuMDI1NCA5MDA5LjU4ODkgOTMwMy4wODg5IDkwMDYuNjE4MiA5MzA2Ljg2NjIgOTAwNi42MTgyTDkzMjguOTI0OCA5MDA2LjYxODJaIiBmaWxsLXJ1bGU9ImV2ZW5vZGQiLz48L3N2Zz4=',
  },
  {
    letter: 'r',
    delay: '168ms',
    uri: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA3MzMuNDg0NCAxMDYuMDAwOTgiPjxwYXRoIHRyYW5zZm9ybT0idHJhbnNsYXRlKC04ODE2LjA2OTMzNTk0IC04OTQ2KSIgZD0iTTkzNjQuNDc3NSA5MDEzLjU5MDhDOTM2NC40Nzc1IDg5OTguMjU1OSA5Mzc1LjE3MTkgODk4NS40Mzk1IDkzODkuNDUwMiA4OTgyLjMwNjZDOTM5My4xMzQ4IDg5ODEuNDk4IDkzOTYuMjM3MyA4OTg0LjU0NTkgOTM5Ni4yMzczIDg5ODguMjEwOUw5Mzk2LjIzNzMgODk5Mi4yOTM5QzkzOTYuMjM3MyA4OTk1Ljk2IDkzOTMuMDAzOSA4OTk4LjgwMDggOTM4OS42NjIxIDkwMDAuNTA5OEM5Mzg0LjkzMTYgOTAwMi45Mjk3IDkzODEuNjkxNCA5MDA3Ljg3ODkgOTM4MS42OTE0IDkwMTMuNTkwOEw5MzgxLjY5NzMgOTA0NS4yMzM0QzkzODEuNjk3MyA5MDQ4Ljg5NzUgOTM3OC42MzQ4IDkwNTEuODcwMSA5Mzc0Ljg1NzQgOTA1MS44NzAxTDkzNzEuMzE4NCA5MDUxLjg3MDFDOTM2Ny41NDEgOTA1MS44NzAxIDkzNjQuNDc4NSA5MDQ4Ljg5NzUgOTM2NC40Nzg1IDkwNDUuMjMzNEw5MzY0LjQ3ODUgOTAxMy41OTA4TDkzNjQuNDc3NSA5MDEzLjU5MDhaIiBmaWxsLXJ1bGU9ImV2ZW5vZGQiLz48L3N2Zz4=',
  },
  {
    letter: 'u',
    delay: '192ms',
    uri: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA3MzMuNDg0NCAxMDYuMDAwOTgiPjxwYXRoIHRyYW5zZm9ybT0idHJhbnNsYXRlKC04ODI0LjkwODIwMzEyIC04OTQ2KSIgZD0iTTk0MjUuMDc2MiA5MDE4LjkyNzdMOTQyNS4wNzYyIDg5ODguMjEwOUM5NDI1LjA3NjIgODk4NC41NDU5IDk0MjguMTM4NyA4OTgxLjU3NDIgOTQzMS45MTYgODk4MS41NzQyTDk0MzUuNDU3IDg5ODEuNTc0MkM5NDM5LjIzNDQgODk4MS41NzQyIDk0NDIuMjk2OSA4OTg0LjU0NTkgOTQ0Mi4yOTY5IDg5ODguMjA4TDk0NDIuMzAwOCA5MDE4LjkyNzdDOTQ0Mi4zMDA4IDkwMjcuNTMxMiA5NDQ5LjIxODggOTAzNC41MDU5IDk0NTcuNzUzOSA5MDM0LjUwNTlDOTQ2Ni4yODYxIDkwMzQuNTA1OSA5NDczLjIwNyA5MDI3LjUzMTIgOTQ3My4yMDcgOTAxOC45Mjc3TDk0NzMuMjA5IDg5ODguMjA4Qzk0NzMuMjA5IDg5ODQuNTQ1OSA5NDc2LjI3MTUgODk4MS41NzQyIDk0ODAuMDQ3OSA4OTgxLjU3NDJMOTQ4My41ODk4IDg5ODEuNTc0MkM5NDg3LjM2NzIgODk4MS41NzQyIDk0OTAuNDI5NyA4OTg0LjU0NTkgOTQ5MC40Mjk3IDg5ODguMjEwOUw5NDkwLjQyOTcgOTAxOC45Mjc3Qzk0OTAuNDI5NyA5MDM3LjEyMDEgOTQ3NS43OTg4IDkwNTEuODcwMSA5NDU3Ljc1MzkgOTA1MS44NzAxQzk0MzkuNzA2MSA5MDUxLjg3MDEgOTQyNS4wNzYyIDkwMzcuMTIwMSA5NDI1LjA3NjIgOTAxOC45Mjc3WiIgZmlsbC1ydWxlPSJldmVub2RkIi8+PC9zdmc+',
  },
];

export interface ProjectLink {
  readonly label: string;
  readonly href: string;
}

export interface ProfileLink {
  readonly label: string;
  readonly href: string;
}

export interface WritingLink {
  readonly label: string;
  readonly href: string;
}

export interface SkillItem {
  readonly name: string;
  readonly duration: string;
}

export interface SkillGroup {
  readonly id: string;
  readonly category: string;
  readonly items: readonly SkillItem[];
}

export const ABOUT_COPY = {
  heading: 'About',
  intro: 'I’m takumaru, a web engineer who likes Vue.',
  summaryHeading: 'Professional summary',
  summaryParagraphs: [
    'I’ve worked on client projects with teams ranging from about 10 to 200 people, covering everything from early planning and requirements through implementation, integration testing and release.',
    'Across the engineering team, I’m helping introduce architecture decision records (ADRs) and set up a place to keep them, so people can revisit why a design was chosen.',
  ] as readonly string[],
  experienceHeading: 'Work experience',
  experienceRole: 'teamLab · Frontend specialist',
  experiencePeriod: 'April 2023–present',
  experienceParagraph:
    'As the frontend lead on a client project, I help define requirements for the whole project. I also support three engineers in planning their careers and help match their project assignments to the work they want to do.',
  independentHeading: 'Independent work',
  interfaceLead: 'I build UI components and developer tools. On the interface side, ',
  interfaceDetail:
    ' is a Vue bottom sheet you can close with a swipe or the Escape key. When you press Escape, the sheet updates ',
  interfaceEnd: ' so parent state stays in sync.',
  toolingLead: 'For developer tooling, ',
  toolingMiddle: ' generates Storybook stories as component files change, and ',
  toolingEnd: ' runs TypeScript npm release workflows with dry-run and safety steps.',
  bioProjects: [
    { label: 'vue-swipe-modal', href: '/works/vue-swipe-modal' },
    { label: 'auto-story-generator', href: '/works/auto-story-generator' },
    { label: 'rlse.ts', href: '/works/rlse-ts' },
  ] as readonly ProjectLink[],
  writingLead: 'I also write technical articles in Japanese, including ',
  writingMiddle: ' and ',
  writingLinks: [
    {
      label: 'reading W3C APG accordion accessibility requirements for React',
      href: 'https://zenn.dev/takuma_ru/articles/11a63962c4f514',
    },
    {
      label: 'comparing Web Animations API, Framer Motion, and react-spring in React',
      href: 'https://zenn.dev/takuma_ru/articles/e8b6a0df7a72cd',
    },
  ] as readonly WritingLink[],
} as const;

export const SKILLS_COPY = {
  heading: 'Skills',
  groups: [
    {
      id: 'skills-languages',
      category: 'Languages',
      items: [{ name: 'TypeScript', duration: '3 to under 5 years' }],
    },
    {
      id: 'skills-frontend',
      category: 'Frontend libraries and frameworks',
      items: [
        { name: 'React', duration: '3 to under 5 years' },
        { name: 'Vue.js', duration: '3 to under 5 years' },
        { name: 'Next.js', duration: '3 to under 5 years' },
        { name: 'Nuxt', duration: '3 to under 5 years' },
      ],
    },
    {
      id: 'skills-cloud',
      category: 'Cloud platforms and services',
      items: [
        { name: 'AWS', duration: '2 to under 3 years' },
        { name: 'AWS Lambda', duration: '2 to under 3 years' },
        { name: 'Cloudflare', duration: '2 to under 3 years' },
        { name: 'Firebase', duration: '1 to under 2 years' },
      ],
    },
    {
      id: 'skills-workflows',
      category: 'Development workflows',
      items: [{ name: 'CI/CD', duration: '3 to under 5 years' }],
    },
  ] as readonly SkillGroup[],
  asOfPrefix: 'Self-reported experience as of ',
  asOfDateTime: '2026-04-21',
  asOfDateLabel: 'April 21, 2026',
  asOfSuffix: '.',
} as const;

export interface ThemeOption {
  readonly value: 'system' | 'light' | 'dark';
  readonly label: string;
}

export const FOOTER_COPY = {
  heading: 'Elsewhere',
  profilesAriaLabel: 'Public profiles',
  profiles: [
    { label: 'GitHub (@takuma-ru)', href: 'https://github.com/takuma-ru' },
    { label: 'Bluesky (@takuma-ru.bsky.social)', href: 'https://bsky.app/profile/takuma-ru.bsky.social' },
    { label: 'X (@takumaru_2222)', href: 'https://twitter.com/takumaru_2222' },
  ] as readonly ProfileLink[],
  themeGroupLabel: 'Theme',
  themeOptions: [
    { value: 'system', label: 'System' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ] as readonly ThemeOption[],
  backToTopLabel: 'Back to top ↑',
} as const;
