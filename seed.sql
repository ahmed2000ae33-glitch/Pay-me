-- بدّل القيم: API_KEY_HASH = sha256 للمفتاح اللي هتديه للموقع
INSERT INTO sites(id,name,api_key_hash,callback_url,callback_secret) VALUES('site1','My Site 1','API_KEY_HASH','https://site1.pages.dev/api/pay-callback','CALLBACK_SECRET');
INSERT INTO plans(site_id,plan,price_cents,days) VALUES('site1','monthly',20000,30);
