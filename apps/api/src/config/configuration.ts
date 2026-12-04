export default () => ({
    port: parseInt(process.env.PORT, 10) || 3000,
    db: {
         host: process.env.DB_HOST || 'localhost',

         port: parseInt(process.env.DB_PORT, 10) || 5432,
         user: process.env.DB_USER || 'erp',
         pass: process.env.DB_PASS || 'erp_pass',
         name: process.env.DB_NAME || 'erp_db',
    },

    redis: {
         host: process.env.REDIS_HOST || 'localhost',
         port: parseInt(process.env.REDIS_PORT, 10) || 6379,
    },

    jwt: {
         secret: process.env.JWT_SECRET || 'dev_secret',

         expires: process.env.JWT_EXPIRES || '12h',
    },
    defaultTaxRate: parseFloat(process.env.DEFAULT_TAX_RATE || '14'),
});
