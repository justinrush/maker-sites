INSERT INTO users (id, display_name) VALUES
  ('owner-fern', 'Mara Vale'),
  ('owner-clay', 'Ivo Reed')
ON CONFLICT(id) DO NOTHING;

INSERT INTO provider_identities (provider, subject, user_id) VALUES
  ('google', 'fixture-fern', 'owner-fern'),
  ('facebook', 'fixture-clay', 'owner-clay')
ON CONFLICT(provider, subject) DO NOTHING;

INSERT INTO site_requests (id, requesting_user_id, desired_slug, status) VALUES
  ('request-fern', 'owner-fern', 'fern-and-spindle', 'approved'),
  ('request-clay', 'owner-clay', 'clay-finch', 'approved')
ON CONFLICT(id) DO NOTHING;

INSERT INTO sites (id, request_id, owner_id, slug) VALUES
  ('site-fern', 'request-fern', 'owner-fern', 'fern-and-spindle'),
  ('site-clay', 'request-clay', 'owner-clay', 'clay-finch')
ON CONFLICT(id) DO NOTHING;

INSERT INTO hostnames (hostname, site_id, status) VALUES
  ('fern-and-spindle.shops.localhost', 'site-fern', 'ready'),
  ('clay-finch.shops.localhost', 'site-clay', 'ready')
ON CONFLICT(hostname) DO NOTHING;

INSERT INTO publications (site_id, revision, content) VALUES
  ('site-fern', 1, '{
    "profile": {
      "name": "Fern & Spindle",
      "introduction": "Small runs of handwoven accessories.",
      "contactUrl": "mailto:hello@fern-and-spindle.example"
    },
    "theme": {
      "layout": "gallery", "palette": "fern", "typography": "serif",
      "sections": ["gallery", "journal"]
    },
    "products": [{
      "slug": "meadow-scarf", "title": "Meadow Scarf", "description": "Handwoven linen in moss green.",
      "price": { "amountMinor": 7800, "currency": "USD" }, "availability": "available", "photos": []
    }],
    "posts": [{
      "slug": "first-warp", "title": "The first warp", "body": "I wound the linen warp this week."
    }]
  }'),
  ('site-clay', 1, '{
    "profile": {
      "name": "Clay Finch",
      "introduction": "Wheel-thrown stoneware for the kitchen.",
      "contactUrl": "mailto:hello@clay-finch.example"
    },
    "theme": {
      "layout": "journal", "palette": "clay", "typography": "sans",
      "sections": ["journal", "gallery"]
    },
    "products": [{
      "slug": "speckled-cup", "title": "Speckled Cup", "description": "Stoneware with an oat glaze.",
      "price": { "amountMinor": 3200, "currency": "USD" }, "availability": "sold", "photos": []
    }],
    "posts": [{
      "slug": "kiln-notes", "title": "Kiln notes", "body": "The first oat glaze batch came out this morning."
    }]
  }')
ON CONFLICT(site_id) DO NOTHING;

INSERT INTO drafts (site_id, revision, content)
SELECT site_id, revision + 1, json_insert(content, '$.posts[#]', json(
  CASE site_id WHEN 'site-fern' THEN
    '{"slug":"dye-notes","title":"Dye notes","body":"Planning a second linen colorway."}'
  ELSE
    '{"slug":"test-tiles","title":"Test tiles","body":"Trying a blue glaze next week."}'
  END
))
FROM publications
WHERE site_id IN ('site-fern', 'site-clay')
ON CONFLICT(site_id) DO NOTHING;
