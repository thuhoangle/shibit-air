-- When the band measured in the last day and a half. Holds times and no heart rate.
ALTER TABLE health_connections ADD COLUMN band_wear TEXT CHECK (json_valid(band_wear));
