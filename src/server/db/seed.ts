import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { config } from '../config.js';
import { getDb, type DbClient } from './index.js';

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export async function seedDatabase(
  db?: DbClient,
  options?: { force?: boolean },
): Promise<{ restaurants: number; dishes: number; skipped: boolean }> {
  const client = db ?? (await getDb());

  const existing = await client.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM restaurants');
  const existingCount = Number(existing?.cnt ?? 0);
  if (existingCount >= 120 && !options?.force) {
    const dishRow = await client.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM dishes');
    return {
      restaurants: existingCount,
      dishes: Number(dishRow?.cnt ?? 0),
      skipped: true,
    };
  }

  const restaurantsPath = path.join(config.datasetDir, 'restaurants.json');
  const dishesPath = path.join(config.datasetDir, 'dishes.json');

  const restaurants: RawRestaurant[] = JSON.parse(fs.readFileSync(restaurantsPath, 'utf-8'));
  const dishes: RawDish[] = JSON.parse(fs.readFileSync(dishesPath, 'utf-8'));

  if (client.dialect === 'sqlite') {
    await client.execRaw('BEGIN TRANSACTION');
  }
  try {
    const upsertRestSql =
      client.dialect === 'postgres'
        ? `INSERT INTO restaurants (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (id) DO UPDATE SET
             name = EXCLUDED.name, city = EXCLUDED.city, cuisine = EXCLUDED.cuisine,
             description = EXCLUDED.description, lat = EXCLUDED.lat, lng = EXCLUDED.lng,
             rating = EXCLUDED.rating, open_hours = EXCLUDED.open_hours,
             is_open = EXCLUDED.is_open, price_band = EXCLUDED.price_band`
        : `INSERT OR REPLACE INTO restaurants (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

    for (const r of restaurants) {
      await client.execute(upsertRestSql, [
        r.id,
        r.name,
        r.city,
        r.cuisine,
        r.description,
        r.lat,
        r.lng,
        r.rating,
        r.open_hours,
        r.is_open,
        r.price_band,
      ]);
    }

    const upsertDishSql =
      client.dialect === 'postgres'
        ? `INSERT INTO dishes (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (id) DO UPDATE SET
             restaurant_id = EXCLUDED.restaurant_id, name = EXCLUDED.name,
             veg_type = EXCLUDED.veg_type, jain_friendly = EXCLUDED.jain_friendly,
             spice_level = EXCLUDED.spice_level, allergens = EXCLUDED.allergens,
             price = EXCLUDED.price, prep_minutes = EXCLUDED.prep_minutes, rating = EXCLUDED.rating`
        : `INSERT OR REPLACE INTO dishes (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

    for (const d of dishes) {
      await client.execute(upsertDishSql, [
        d.id,
        d.restaurant_id,
        d.name,
        d.veg_type,
        d.jain_friendly,
        d.spice_level,
        JSON.stringify(d.allergens ?? []),
        d.price,
        d.prep_minutes,
        d.rating,
      ]);
    }

    if (client.dialect === 'sqlite') {
      await client.execRaw('COMMIT');
    }
  } catch (err) {
    if (client.dialect === 'sqlite') {
      await client.execRaw('ROLLBACK');
    }
    throw err;
  }

  console.log(`[Seed] Seeded ${restaurants.length} restaurants and ${dishes.length} dishes.`);
  return { restaurants: restaurants.length, dishes: dishes.length, skipped: false };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  seedDatabase(undefined, { force: true })
    .then((res) => {
      console.log('[Seed] Complete:', res);
      process.exit(0);
    })
    .catch((err) => {
      console.error('[Seed] Failed:', err);
      process.exit(1);
    });
}
