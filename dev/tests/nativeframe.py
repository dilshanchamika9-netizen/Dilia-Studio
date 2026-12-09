"""Test helper for Stage B: a tool inside the workspace looks like its old frame to a test.
NFrame(pg) answers the calls tests make on a Playwright Frame. Page script runs with the tool's own document and window
(DiliaHost.current.scope), so document.querySelector('#ws') finds the tool's element, as it did inside the frame."""
import re

class NFrame:
    def __init__(self, pg): self.pg = pg
    async def _cur(self):
        return await self.pg.evaluate("DiliaHost.current ? DiliaHost.current.slug : null")
    @property
    def url(self): return self._url
    async def ready(self, tries=240):
        for _ in range(tries):
            slug = await self._cur()
            if slug and await self.pg.evaluate("!!document.querySelector('.dmod-html:not(.wait)')"):
                self._url = 'http://localhost:8766/' + slug + '/app/?app=1'; return self
            await self.pg.wait_for_timeout(50)
        return None
    def is_detached(self): return False
    def _wrap(self, js):
        s = js.strip()
        if re.match(r'^(async\s*)?(\([^()]*\)|[A-Za-z_$][\w$]*)\s*=>', s) or s.startswith('function') or s.startswith('async function'):
            return "((document, window) => (" + s + "))(DiliaHost.current.scope.document, DiliaHost.current.scope.window)", True
        return "((document, window) => (" + s + "))(DiliaHost.current.scope.document, DiliaHost.current.scope.window)", False
    async def evaluate(self, js, arg=None):
        w, fn = self._wrap(js)
        if fn: return await self.pg.evaluate("(a) => { const f = " + w + "; return f(a); }", arg)
        return await self.pg.evaluate(w) if arg is None else await self.pg.evaluate(w, arg)
    def __getattr__(self, k): return getattr(self.pg, k)   # click, locator, fill, wait_for_selector, ... on the page itself

async def native_frame(pg, tries=240):
    """The open tool: inside the workspace (NFrame), or a tool that still runs in a frame (the Playwright Frame)."""
    for _ in range(tries):
        if await pg.evaluate("!!document.querySelector('.dmod-html:not(.wait)') && !!(window.DiliaHost && DiliaHost.current)"):
            return await NFrame(pg).ready()
        for f in reversed(pg.frames):
            if '?app=1' in f.url and not f.is_detached():
                try:
                    if await f.evaluate("document.readyState") == 'complete': return f
                except Exception: pass
        await pg.wait_for_timeout(50)
    return None
