-- Refresh videos presses per person per day (ADR-0019 clause 3). A refresh
-- calls the model and then YouTube, so one account could otherwise spend the
-- platform's daily token budget by pressing it over and over. Each person gets
-- a fixed number per server UTC day across all their plans; the count lives
-- here and the cap in code (insights.VideoRefreshCap).
--
-- A refresh that stores nothing gives its spend back, so spent never drops
-- below 0. Users are referenced by id only: auth owns them, so there is no
-- foreign key. Old days are never read again and are safe to delete.
CREATE TABLE video_refresh_counters (
    user_id      UUID NOT NULL,
    refresh_date DATE NOT NULL,
    spent        INTEGER NOT NULL CHECK (spent >= 0),
    PRIMARY KEY (user_id, refresh_date)
);
