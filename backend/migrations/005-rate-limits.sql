CREATE TABLE IF NOT EXISTS request_limits (
 bucket_key BINARY(32) NOT NULL, window_id BIGINT NOT NULL, hits INT UNSIGNED NOT NULL,
 PRIMARY KEY(bucket_key,window_id), INDEX expiry(window_id)
);
