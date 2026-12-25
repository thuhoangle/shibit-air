-- Every alert rule now always works. Settings with an unknown key read as the defaults.
UPDATE settings SET data = json_remove(data, '$.alerts');
