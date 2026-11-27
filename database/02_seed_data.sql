-- Génération de données fictives (100 000 clients, 1 000 000 factures)
-- On peut changer les 2 variables ci-dessous pour avoir plus ou moins de lignes.
USE ERP_PROD;
GO

DECLARE @nb_customers INT = 100000;
DECLARE @nb_invoices  INT = 1000000;

-- Table de nombres 1..N (on croise une grosse table système avec elle-même)
SELECT TOP (@nb_invoices) ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) AS n
INTO #nums
FROM sys.all_objects a CROSS JOIN sys.all_objects b;

-- Clients
INSERT INTO Customer
SELECT n,
       CHOOSE(n % 10 + 1, 'Amal','Karim','Sofia','Yanis','Lea','Omar','Nina','Hugo','Sara','Adam'),
       CHOOSE(n % 8 + 1, 'Martin','Bernard','Dubois','Kettani','Leroy','Moreau','Simon','Laurent'),
       CONCAT('client', n, '@example.com'),
       CHOOSE(n % 6 + 1, 'Paris','Lyon','Marseille','Toulouse','Lille','Nantes'),
       DATEADD(DAY, -(ABS(CHECKSUM(NEWID())) % 1500), GETDATE())
FROM #nums WHERE n <= @nb_customers;

-- Factures : dates sur ~2 ans, 70% payées
INSERT INTO Invoice
SELECT n,
       ABS(CHECKSUM(NEWID())) % @nb_customers + 1,
       DATEADD(DAY, -(ABS(CHECKSUM(NEWID())) % 730), CAST(GETDATE() AS DATE)),
       CAST(10 + (ABS(CHECKSUM(NEWID())) % 99000) / 100.0 AS DECIMAL(10,2)),
       CASE WHEN ABS(CHECKSUM(NEWID())) % 10 < 7 THEN 'PAID'
            WHEN ABS(CHECKSUM(NEWID())) % 2 = 0 THEN 'PENDING'
            ELSE 'CANCELLED' END
FROM #nums WHERE n <= @nb_invoices;

-- Paiements : un paiement pour chaque facture PAID, quelques jours après la facture
INSERT INTO Payment
SELECT ROW_NUMBER() OVER (ORDER BY invoice_id),
       invoice_id,
       DATEADD(DAY, ABS(CHECKSUM(NEWID())) % 30, invoice_date),
       amount,
       CHOOSE(ROW_NUMBER() OVER (ORDER BY invoice_id) % 4 + 1, 'CARD','TRANSFER','CASH','PAYPAL')  -- valeur déterministe (CHOOSE + NEWID() peut renvoyer NULL)
FROM Invoice WHERE status = 'PAID';

DROP TABLE #nums;
GO

SELECT 'Customer' AS table_name, COUNT(*) AS nb_lignes FROM Customer
UNION ALL SELECT 'Invoice', COUNT(*) FROM Invoice
UNION ALL SELECT 'Payment', COUNT(*) FROM Payment;
GO
