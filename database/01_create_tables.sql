-- Création de la base et des 3 tables du sujet
IF DB_ID('ERP_PROD') IS NULL
    CREATE DATABASE ERP_PROD;
GO

USE ERP_PROD;
GO

IF OBJECT_ID('Payment') IS NOT NULL DROP TABLE Payment;
IF OBJECT_ID('Invoice') IS NOT NULL DROP TABLE Invoice;
IF OBJECT_ID('Customer') IS NOT NULL DROP TABLE Customer;
GO

CREATE TABLE Customer (
    customer_id INT PRIMARY KEY,
    first_name  NVARCHAR(50),
    last_name   NVARCHAR(50),
    email       NVARCHAR(100),
    city        NVARCHAR(50),
    created_at  DATETIME
);

CREATE TABLE Invoice (
    invoice_id   INT PRIMARY KEY,
    customer_id  INT NOT NULL REFERENCES Customer(customer_id),
    invoice_date DATE,
    amount       DECIMAL(10,2),
    status       NVARCHAR(20)
);

CREATE TABLE Payment (
    payment_id     INT PRIMARY KEY,
    invoice_id     INT NOT NULL REFERENCES Invoice(invoice_id),
    payment_date   DATE,
    amount         DECIMAL(10,2),
    payment_method NVARCHAR(30)
);
GO
