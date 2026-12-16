begin;

-- Refresh only the three supplier pages that were live-scraped during this audit.
-- Keep ResoFit-managed external checkout, resale fulfilment and supplier media rights disabled.
update public.commerce_offers
set availability = 'in_stock',
    price = 8500,
    verified_at = '2026-12-16T21:57:49.961Z'::timestamptz,
    metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
      'source_page_checked_at', '2026-12-16T21:57:49.961Z',
      'price_checked_at', '2026-12-16T21:57:49.961Z',
      'stock_checked_at', '2026-12-16T21:57:49.961Z',
      'seller_checked_at', '2026-12-16T21:57:49.961Z',
      'direct_product_url_verified', true,
      'source_page_verified', true,
      'price_verified', true,
      'stock_verified', true,
      'stock_status_verified', true,
      'observed_stock_state', 'in_stock',
      'observed_stock_quantity', 107,
      'supplier_price', 8500,
      'previous_offer_price_ngn', 10140,
      'resofit_proposed_retail_price_ngn', 10140,
      'retail_price_ngn', 8500,
      'source_seller_name', 'Nonsman Online',
      'seller_verified', true,
      'pricing_basis', 'supplier_public_page_snapshot',
      'listing_mode', 'supplier_direct_listing_only',
      'source_page_evidence', jsonb_build_object(
        'method', 'firecrawl_live_scrape',
        'checked_at', '2026-12-16T21:57:49.961Z',
        'status_code', 200,
        'product_url', 'https://nonsmanonline.com/product/ay-49g-video-making-kit/',
        'price_ngn', 8500,
        'stock_state', 'in_stock',
        'stock_quantity', 107,
        'scrape_id', '01a280dc-2032-73db-b55e-6ea518d78d8d'
      ),
      'supplier_checkout_flow_verified', false,
      'external_checkout_enabled', false,
      'fulfillment_verified', false,
      'fulfillment_ready', false,
      'third_party_supplier_contract_verified', false,
      'media_rights_verified', false
    ),
    updated_at = now()
where id = 'fd722547-a377-4ce7-9c77-4c29351a199f';

update public.commerce_offers
set availability = 'in_stock',
    price = 16000,
    verified_at = '2026-12-16T21:57:49.961Z'::timestamptz,
    metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
      'source_page_checked_at', '2026-12-16T21:57:49.961Z',
      'price_checked_at', '2026-12-16T21:57:49.961Z',
      'stock_checked_at', '2026-12-16T21:57:49.961Z',
      'seller_checked_at', '2026-12-16T21:57:49.961Z',
      'direct_product_url_verified', true,
      'source_page_verified', true,
      'price_verified', true,
      'stock_verified', true,
      'stock_status_verified', true,
      'observed_stock_state', 'in_stock',
      'observed_stock_quantity', 20,
      'supplier_price', 16000,
      'previous_offer_price_ngn', 20800,
      'resofit_proposed_retail_price_ngn', 20800,
      'retail_price_ngn', 16000,
      'source_seller_name', 'Olubee Store',
      'seller_verified', true,
      'pricing_basis', 'supplier_public_page_snapshot',
      'listing_mode', 'supplier_direct_listing_only',
      'source_page_evidence', jsonb_build_object(
        'method', 'firecrawl_live_scrape',
        'checked_at', '2026-12-16T21:57:49.961Z',
        'status_code', 200,
        'product_url', 'https://olubeestores.com/product/12-inches-ringlight/',
        'price_ngn', 16000,
        'stock_state', 'in_stock',
        'stock_quantity', 20,
        'scrape_id', '01a280dc-21c6-7647-95ba-04fd6de6d412'
      ),
      'supplier_checkout_flow_verified', false,
      'external_checkout_enabled', false,
      'fulfillment_verified', false,
      'fulfillment_ready', false,
      'third_party_supplier_contract_verified', false,
      'media_rights_verified', false
    ),
    updated_at = now()
where id = '5944c44c-c5a9-4d89-8bfd-caead6b35fe0';

update public.commerce_offers
set availability = 'in_stock',
    price = 26999,
    verified_at = '2026-12-16T21:57:49.961Z'::timestamptz,
    metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
      'source_page_checked_at', '2026-12-16T21:57:49.961Z',
      'price_checked_at', '2026-12-16T21:57:49.961Z',
      'stock_checked_at', '2026-12-16T21:57:49.961Z',
      'seller_checked_at', '2026-12-16T21:57:49.961Z',
      'direct_product_url_verified', true,
      'source_page_verified', true,
      'price_verified', true,
      'stock_verified', true,
      'stock_status_verified', true,
      'observed_stock_state', 'in_stock',
      'observed_stock_quantity', null,
      'supplier_price', 26999,
      'previous_offer_price_ngn', 25649,
      'resofit_proposed_retail_price_ngn', 25649,
      'retail_price_ngn', 26999,
      'source_seller_name', 'Brianna store',
      'seller_verified', true,
      'pricing_basis', 'supplier_public_page_snapshot',
      'listing_mode', 'supplier_direct_listing_only',
      'source_page_evidence', jsonb_build_object(
        'method', 'firecrawl_live_scrape',
        'checked_at', '2026-12-16T21:57:49.961Z',
        'status_code', 200,
        'product_url', 'https://www.jumia.com.ng/generic-f15-2-all-in-1-wireless-microphone-kit-2mics-handheld-stick-lavalier-lapel-holder-for-all-phone-computer-studio-vlog-video-recording-418711773.html',
        'price_ngn', 26999,
        'stock_state', 'in_stock',
        'stock_quantity', null,
        'seller', 'Brianna store',
        'scrape_id', '01a280dc-20b2-7109-bd43-510c82e8c04b'
      ),
      'supplier_checkout_flow_verified', false,
      'external_checkout_enabled', false,
      'fulfillment_verified', false,
      'fulfillment_ready', false,
      'third_party_supplier_contract_verified', false,
      'media_rights_verified', false
    ),
    updated_at = now()
where id = '964224d5-3268-4e65-8bdd-4d241598cbfb';

-- Public, additive creator-gear collection. Supplier listings link to their own product pages;
-- they are not ResoFit checkout offers.
insert into public.experience_page_registry (
  id, page_type, source_type, source_key, slug, canonical_path, template_key,
  status, version, manifest, seo, commerce, access, media, published_at
)
values (
  gen_random_uuid(), 'commerce_collection', 'commerce', 'creator:live-creator-gear',
  'live-creator-gear', '/shop/collection/live-creator-gear', 'commerce_collection_v1',
  'published', 1,
  jsonb_build_object(
    'title', 'Live Creator Gear',
    'description', 'ChatB2K Omni-recommended live-streaming tools, creator gadgets and accessories: video-making kits, ring lights and wireless microphones. Each listing opens the supplier’s exact product page. ResoFit-managed external checkout remains disabled until supplier contract, fulfilment and payment evidence are independently verified.',
    'filters', jsonb_build_array('live_streaming', 'creator_tools', 'microphones', 'lighting', 'tripods', 'gadgets', 'accessories'),
    'items', jsonb_build_array(
      jsonb_build_object(
        'kind', 'external_candidate', 'title', 'AY-49G Video Making Kit',
        'source_offer_id', 'fd722547-a377-4ce7-9c77-4c29351a199f',
        'external_product_id', '6c0328cc-169a-4365-9763-64f99759c2bb',
        'source_product_url', 'https://nonsmanonline.com/product/ay-49g-video-making-kit/',
        'source_page_verified', true, 'source_listing_mode', 'supplier_direct_listing_only',
        'listing_eligible', true, 'purchase_enabled', false, 'fulfillment_mode', 'physical',
        'description', 'All-in-one live-streaming and video-making kit with LED ring light, microphone, tripod and phone holder.',
        'source_page_evidence', jsonb_build_object(
          'method', 'firecrawl_live_scrape', 'checked_at', '2026-12-16T21:57:49.961Z',
          'product_url', 'https://nonsmanonline.com/product/ay-49g-video-making-kit/',
          'status_code', 200, 'price_ngn', 8500, 'stock_state', 'in_stock', 'stock_quantity', 107
        )
      ),
      jsonb_build_object(
        'kind', 'external_candidate', 'title', '12 Inches Ringlight',
        'source_offer_id', '5944c44c-c5a9-4d89-8bfd-caead6b35fe0',
        'external_product_id', 'f82abb99-83b1-47af-90ce-e6d8e617883a',
        'source_product_url', 'https://olubeestores.com/product/12-inches-ringlight/',
        'source_page_verified', true, 'source_listing_mode', 'supplier_direct_listing_only',
        'listing_eligible', true, 'purchase_enabled', false, 'fulfillment_mode', 'physical',
        'description', '12-inch ring light with tripod stand, phone holder and Bluetooth remote; supplier page showed 20 units.',
        'source_page_evidence', jsonb_build_object(
          'method', 'firecrawl_live_scrape', 'checked_at', '2026-12-16T21:57:49.961Z',
          'product_url', 'https://olubeestores.com/product/12-inches-ringlight/',
          'status_code', 200, 'price_ngn', 16000, 'stock_state', 'in_stock', 'stock_quantity', 20
        )
      ),
      jsonb_build_object(
        'kind', 'external_candidate', 'title', 'F15-2 Dual Wireless Microphone Kit',
        'source_offer_id', '964224d5-3268-4e65-8bdd-4d241598cbfb',
        'external_product_id', '418711773',
        'source_product_url', 'https://www.jumia.com.ng/generic-f15-2-all-in-1-wireless-microphone-kit-2mics-handheld-stick-lavalier-lapel-holder-for-all-phone-computer-studio-vlog-video-recording-418711773.html',
        'source_page_verified', true, 'source_listing_mode', 'supplier_direct_listing_only',
        'listing_eligible', true, 'purchase_enabled', false, 'fulfillment_mode', 'physical',
        'description', 'Dual wireless lavalier microphone kit with two microphones and handheld receiver for mobile recording and live streaming.',
        'source_page_evidence', jsonb_build_object(
          'method', 'firecrawl_live_scrape', 'checked_at', '2026-12-16T21:57:49.961Z',
          'product_url', 'https://www.jumia.com.ng/generic-f15-2-all-in-1-wireless-microphone-kit-2mics-handheld-stick-lavalier-lapel-holder-for-all-phone-computer-studio-vlog-video-recording-418711773.html',
          'status_code', 200, 'price_ngn', 26999, 'stock_state', 'in_stock', 'stock_quantity', null,
          'seller', 'Brianna store'
        )
      )
    ),
    'checkout', jsonb_build_object(
      'first_party_authority', 'paystack-init',
      'external_candidate_purchase_enabled', false,
      'mixed_external_cart_supported', false
    )
  ),
  jsonb_build_object(
    'title', 'Live Creator Gear | Elite NG',
    'description', 'ChatB2K-recommended live-streaming kits, lighting and microphones from registered supplier product pages.'
  ),
  jsonb_build_object(
    'first_party_authority', 'paystack-init',
    'external_candidate_purchase_enabled', false,
    'mixed_external_cart_supported', false,
    'supplier_listing_mode', 'direct_product_page_only'
  ),
  jsonb_build_object('visibility', 'public'),
  '{}'::jsonb,
  now()
)
on conflict (canonical_path) do update
set source_key = excluded.source_key,
    status = 'published',
    version = public.experience_page_registry.version + 1,
    manifest = excluded.manifest,
    seo = excluded.seo,
    commerce = excluded.commerce,
    access = excluded.access,
    media = excluded.media,
    published_at = coalesce(public.experience_page_registry.published_at, now()),
    updated_at = now();

-- First-party digital products use the existing Paystack checkout and delivery pipeline.
insert into public.experience_page_registry (
  id, page_type, source_type, source_key, slug, canonical_path, template_key,
  status, version, manifest, seo, commerce, access, media, published_at
)
values (
  gen_random_uuid(), 'commerce_collection', 'commerce', 'first_party:digital-products',
  'digital-products', '/shop/collection/digital-products', 'commerce_collection_v1',
  'published', 1,
  jsonb_build_object(
    'title', 'Digital Products',
    'description', 'Published ResoFit and ResoFlex digital guides and programs. Select a product and complete checkout through the existing Paystack payment flow; digital fulfilment remains on the existing delivery pipeline.',
    'filters', jsonb_build_array('digital', 'guides', 'programs', 'meal_plans', 'wellness'),
    'items', jsonb_build_array(
      jsonb_build_object('kind', 'first_party_product', 'sku', 'res-dig-reset', 'title', 'ResoFit 7-Day Meal & Workout Reset', 'status', 'published', 'fulfillment_mode', 'digital', 'price_source', 'catalog-public', 'purchase_enabled', true),
      jsonb_build_object('kind', 'first_party_product', 'sku', 'RESO-DIG-LIFE-001', 'title', 'ResoFit 7-Day Lifestyle & Habit Reset', 'status', 'published', 'fulfillment_mode', 'digital', 'price_source', 'catalog-public', 'purchase_enabled', true),
      jsonb_build_object('kind', 'first_party_product', 'sku', 'B2K-001', 'title', 'B2K-START™', 'status', 'published', 'fulfillment_mode', 'digital', 'price_source', 'catalog-public', 'purchase_enabled', true),
      jsonb_build_object('kind', 'first_party_product', 'sku', 'SHOPIFY-PRODUCT-10403922870552', 'title', 'Meal Move — Enhanced Meal & Move Protocol', 'status', 'published', 'fulfillment_mode', 'digital', 'price_source', 'catalog-public', 'purchase_enabled', true),
      jsonb_build_object('kind', 'first_party_product', 'sku', 'RF-SKU-013', 'title', 'ResoFlex 90 Day Metabolic Transformation', 'status', 'published', 'fulfillment_mode', 'digital', 'price_source', 'catalog-public', 'purchase_enabled', true),
      jsonb_build_object('kind', 'first_party_product', 'sku', 'RF-PROG-90', 'title', 'ResoFlex 90-Day Body Reset Program (Digital)', 'status', 'published', 'fulfillment_mode', 'digital', 'price_source', 'catalog-public', 'purchase_enabled', true),
      jsonb_build_object('kind', 'first_party_product', 'sku', 'SHOPIFY-PRODUCT-10403922903320', 'title', 'Fitness Evolution Guide', 'status', 'published', 'fulfillment_mode', 'digital', 'price_source', 'catalog-public', 'purchase_enabled', true),
      jsonb_build_object('kind', 'first_party_product', 'sku', 'SHOPIFY-PRODUCT-10403924738328', 'title', 'ResoFlex Nigerian Nutrition Protocol', 'status', 'published', 'fulfillment_mode', 'digital', 'price_source', 'catalog-public', 'purchase_enabled', true)
    ),
    'checkout', jsonb_build_object(
      'first_party_authority', 'paystack-init',
      'digital_delivery_authority', 'digital-product-delivery-worker',
      'external_candidate_purchase_enabled', false,
      'mixed_external_cart_supported', false
    )
  ),
  jsonb_build_object(
    'title', 'Digital Products | ResoFit & ResoFlex',
    'description', 'Published first-party digital guides and programs with existing Paystack checkout.'
  ),
  jsonb_build_object(
    'first_party_authority', 'paystack-init',
    'digital_delivery_authority', 'digital-product-delivery-worker',
    'external_candidate_purchase_enabled', false,
    'mixed_external_cart_supported', false
  ),
  jsonb_build_object('visibility', 'public'),
  '{}'::jsonb,
  now()
)
on conflict (canonical_path) do update
set source_key = excluded.source_key,
    status = 'published',
    version = public.experience_page_registry.version + 1,
    manifest = excluded.manifest,
    seo = excluded.seo,
    commerce = excluded.commerce,
    access = excluded.access,
    media = excluded.media,
    published_at = coalesce(public.experience_page_registry.published_at, now()),
    updated_at = now();

commit;
