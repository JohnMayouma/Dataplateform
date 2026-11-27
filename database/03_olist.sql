-- Base OLIST : dataset public Kaggle "Brazilian E-Commerce Public Dataset by Olist"
-- (≈ 100 000 commandes passées entre 2016 et 2018 sur la marketplace brésilienne Olist).
-- Les fichiers CSV sont téléchargés par init_olist.sh dans database/olist/csv/ (monté dans /scripts du conteneur).
-- Le script peut être relancé : la base OLIST est recréée et rechargée.
-- Collation UTF-8 : sous Linux, BULK INSERT ne gère pas l'option CODEPAGE ; avec une base en UTF-8, les colonnes
-- VARCHAR stockent directement l'UTF-8 des fichiers (accents portugais : "são paulo").

IF DB_ID('OLIST') IS NOT NULL
BEGIN
    ALTER DATABASE OLIST SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
    DROP DATABASE OLIST;
END
GO
CREATE DATABASE OLIST COLLATE Latin1_General_100_CI_AS_SC_UTF8;
GO
USE OLIST;
GO

CREATE TABLE customers (
    customer_id              CHAR(32)      NOT NULL PRIMARY KEY,  -- identifiant du client pour UNE commande
    customer_unique_id       CHAR(32)      NOT NULL,              -- identifiant réel de la personne
    customer_zip_code_prefix VARCHAR(5)    NOT NULL,
    customer_city            VARCHAR(60)  NOT NULL,
    customer_state           CHAR(2)       NOT NULL
);

CREATE TABLE orders (
    order_id                      CHAR(32)     NOT NULL PRIMARY KEY,
    customer_id                   CHAR(32)     NOT NULL,
    order_status                  VARCHAR(20)  NOT NULL,          -- delivered, shipped, canceled...
    order_purchase_timestamp      DATETIME2(0) NOT NULL,
    order_approved_at             DATETIME2(0) NULL,
    order_delivered_carrier_date  DATETIME2(0) NULL,
    order_delivered_customer_date DATETIME2(0) NULL,
    order_estimated_delivery_date DATETIME2(0) NULL
);

CREATE TABLE order_items (
    order_id            CHAR(32)      NOT NULL,
    order_item_id       INT           NOT NULL,                   -- numéro de l'article dans la commande
    product_id          CHAR(32)      NOT NULL,
    seller_id           CHAR(32)      NOT NULL,
    shipping_limit_date DATETIME2(0)  NOT NULL,
    price               DECIMAL(10,2) NOT NULL,
    freight_value       DECIMAL(10,2) NOT NULL,                   -- frais de port
    PRIMARY KEY (order_id, order_item_id)
);

CREATE TABLE payments (
    order_id             CHAR(32)      NOT NULL,
    payment_sequential   INT           NOT NULL,
    payment_type         VARCHAR(20)   NOT NULL,                  -- credit_card, boleto, voucher, debit_card
    payment_installments INT           NOT NULL,                  -- nombre de mensualités
    payment_value        DECIMAL(10,2) NOT NULL
);

CREATE TABLE reviews (                                            -- review_id n'est pas unique dans le dataset d'origine
    review_id               CHAR(32)       NOT NULL,
    order_id                CHAR(32)       NOT NULL,
    review_score            INT            NOT NULL,              -- note de 1 à 5
    review_comment_title    VARCHAR(100)  NULL,
    review_comment_message  VARCHAR(1000) NULL,
    review_creation_date    DATETIME2(0)   NOT NULL,
    review_answer_timestamp DATETIME2(0)   NOT NULL
);

CREATE TABLE products (                                           -- noms de colonnes d'origine conservés (dont "lenght")
    product_id                 CHAR(32)     NOT NULL PRIMARY KEY,
    product_category_name      VARCHAR(60) NULL,
    product_name_lenght        INT          NULL,
    product_description_lenght INT          NULL,
    product_photos_qty         INT          NULL,
    product_weight_g           INT          NULL,
    product_length_cm          INT          NULL,
    product_height_cm          INT          NULL,
    product_width_cm           INT          NULL
);

CREATE TABLE sellers (
    seller_id              CHAR(32)     NOT NULL PRIMARY KEY,
    seller_zip_code_prefix VARCHAR(5)   NOT NULL,
    seller_city            VARCHAR(60) NOT NULL,
    seller_state           CHAR(2)      NOT NULL
);

CREATE TABLE geolocation (                                        -- ≈ 1 million de lignes (plusieurs points par code postal)
    geolocation_zip_code_prefix VARCHAR(5)   NOT NULL,
    geolocation_lat             FLOAT        NOT NULL,
    geolocation_lng             FLOAT        NOT NULL,
    geolocation_city            VARCHAR(60) NOT NULL,
    geolocation_state           CHAR(2)      NOT NULL
);

CREATE TABLE category_translation (
    product_category_name         VARCHAR(60) NOT NULL PRIMARY KEY,
    product_category_name_english VARCHAR(60) NOT NULL
);
GO

-- Chargement des CSV nettoyés par clean_csv.py (dossier csv_clean) : format CSV standard, en UTF-16 (widechar), en-tête ignoré.
-- Un lot (GO) par table : une erreur sur un fichier n'empêche pas le chargement des autres.
BULK INSERT customers            FROM '/scripts/olist/csv_clean/olist_customers_dataset.csv'           WITH (FORMAT = 'CSV', FIELDQUOTE = '"', FIRSTROW = 2, DATAFILETYPE = 'widechar', ROWTERMINATOR = '\n', TABLOCK);
GO
BULK INSERT orders               FROM '/scripts/olist/csv_clean/olist_orders_dataset.csv'              WITH (FORMAT = 'CSV', FIELDQUOTE = '"', FIRSTROW = 2, DATAFILETYPE = 'widechar', ROWTERMINATOR = '\n', TABLOCK);
GO
BULK INSERT order_items          FROM '/scripts/olist/csv_clean/olist_order_items_dataset.csv'         WITH (FORMAT = 'CSV', FIELDQUOTE = '"', FIRSTROW = 2, DATAFILETYPE = 'widechar', ROWTERMINATOR = '\n', TABLOCK);
GO
BULK INSERT payments             FROM '/scripts/olist/csv_clean/olist_order_payments_dataset.csv'      WITH (FORMAT = 'CSV', FIELDQUOTE = '"', FIRSTROW = 2, DATAFILETYPE = 'widechar', ROWTERMINATOR = '\n', TABLOCK);
GO
BULK INSERT reviews              FROM '/scripts/olist/csv_clean/olist_order_reviews_dataset.csv'       WITH (FORMAT = 'CSV', FIELDQUOTE = '"', FIRSTROW = 2, DATAFILETYPE = 'widechar', ROWTERMINATOR = '\n', TABLOCK);
GO
BULK INSERT products             FROM '/scripts/olist/csv_clean/olist_products_dataset.csv'            WITH (FORMAT = 'CSV', FIELDQUOTE = '"', FIRSTROW = 2, DATAFILETYPE = 'widechar', ROWTERMINATOR = '\n', TABLOCK);
GO
BULK INSERT sellers              FROM '/scripts/olist/csv_clean/olist_sellers_dataset.csv'             WITH (FORMAT = 'CSV', FIELDQUOTE = '"', FIRSTROW = 2, DATAFILETYPE = 'widechar', ROWTERMINATOR = '\n', TABLOCK);
GO
BULK INSERT geolocation          FROM '/scripts/olist/csv_clean/olist_geolocation_dataset.csv'         WITH (FORMAT = 'CSV', FIELDQUOTE = '"', FIRSTROW = 2, DATAFILETYPE = 'widechar', ROWTERMINATOR = '\n', TABLOCK);
GO
BULK INSERT category_translation FROM '/scripts/olist/csv_clean/product_category_name_translation.csv' WITH (FORMAT = 'CSV', FIELDQUOTE = '"', FIRSTROW = 2, DATAFILETYPE = 'widechar', ROWTERMINATOR = '\n', TABLOCK);
GO

-- Contrôle : nombre de lignes chargées par table
SELECT 'customers' AS table_name, COUNT(*) AS nb FROM customers
UNION ALL SELECT 'orders', COUNT(*) FROM orders
UNION ALL SELECT 'order_items', COUNT(*) FROM order_items
UNION ALL SELECT 'payments', COUNT(*) FROM payments
UNION ALL SELECT 'reviews', COUNT(*) FROM reviews
UNION ALL SELECT 'products', COUNT(*) FROM products
UNION ALL SELECT 'sellers', COUNT(*) FROM sellers
UNION ALL SELECT 'geolocation', COUNT(*) FROM geolocation
UNION ALL SELECT 'category_translation', COUNT(*) FROM category_translation;
GO
