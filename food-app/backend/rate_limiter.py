import time
from collections import defaultdict, deque
from fastapi import HTTPException, Request


class SlidingWindowLimiter:
    def __init__(self, limit: int, window_sec: int):
        self.limit = limit
        self.window = window_sec
        self.hits: dict[str, deque] = defaultdict(deque)

    def check(self, key: str) -> None:
        now = time.time()
        q = self.hits[key]
        # Drop timestamps that have left the window
        while q and q[0] <= now - self.window:
            q.popleft()
        if len(q) >= self.limit:
            retry_after = int(self.window - (now - q[0])) + 1
            raise HTTPException(
                status_code=429,
                detail=f"Too many requests. Retry in {retry_after}s",
                headers={"Retry-After": str(retry_after)},
            )
        q.append(now)


limiter = SlidingWindowLimiter(limit=20, window_sec=60)


async def rate_limit(request: Request) -> None:
    limiter.check(request.client.host)
