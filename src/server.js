/**
 * Web Scraper Template Generator - Web Server
 * 
 * Express.js server with API endpoints for generating scraper templates
 */

import express from 'express';
import cors from 'cors';
import archiver from 'archiver';
import path from 'path';
import { fileURLToPath } from 'url';

import { generateMainFile } from './generators/mainGenerator.js';
import { generateInputSchema } from './generators/inputSchemaGenerator.js';
import { generateReadme } from './generators/readmeGenerator.js';
import { generateActorJson } from './generators/actorJsonGenerator.js';
import { generateDockerfile } from './generators/dockerfileGenerator.js';
import { generatePackageJson } from './generators/packageJsonGenerator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// Health check endpoint
app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Generate template endpoint - returns individual files as JSON
app.post('/api/generate', (req, res) => {
    try {
        const config = parseConfig(req.body);
        
        const mainFile = generateMainFile(config);
        const inputSchema = generateInputSchema(config);
        const readme = generateReadme(config);
        const actorJson = generateActorJson(config);
        const dockerfile = generateDockerfile(config);
        const packageJson = generatePackageJson(config);
        
        const fileExtension = config.language === 'typescript' ? 'ts' : 'js';
        
        res.json({
            success: true,
            files: {
                [`src/main.${fileExtension}`]: mainFile,
                '.actor/input_schema.json': JSON.stringify(inputSchema, null, 2),
                '.actor/actor.json': JSON.stringify(actorJson, null, 2),
                '.actor/Dockerfile': dockerfile,
                'package.json': JSON.stringify(packageJson, null, 2),
                'README.md': readme,
            },
            config: {
                pageFunctionType: config.pageFunctionType,
                language: config.language,
                extractSelectorsCount: config.extractSelectors.length,
                followLinks: config.followLinks,
                useApifyProxy: config.useApifyProxy,
            },
        });
    } catch (error) {
        console.error('Error generating template:', error);
        res.status(500).json({
            success: false,
            error: error.message,
        });
    }
});

// Generate and download ZIP endpoint
app.post('/api/generate/zip', async (req, res) => {
    try {
        const config = parseConfig(req.body);
        
        const mainFile = generateMainFile(config);
        const inputSchema = generateInputSchema(config);
        const readme = generateReadme(config);
        const actorJson = generateActorJson(config);
        const dockerfile = generateDockerfile(config);
        const packageJson = generatePackageJson(config);
        
        const fileExtension = config.language === 'typescript' ? 'ts' : 'js';
        
        // Create ZIP archive
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', 'attachment; filename=actor-template.zip');
        
        const archive = archiver('zip', { zlib: { level: 9 } });
        archive.pipe(res);
        
        // Add files to archive
        archive.append(mainFile, { name: `src/main.${fileExtension}` });
        archive.append(JSON.stringify(inputSchema, null, 2), { name: '.actor/input_schema.json' });
        archive.append(JSON.stringify(actorJson, null, 2), { name: '.actor/actor.json' });
        archive.append(dockerfile, { name: '.actor/Dockerfile' });
        archive.append(JSON.stringify(packageJson, null, 2), { name: 'package.json' });
        archive.append(readme, { name: 'README.md' });
        
        // Add sample INPUT.json
        const sampleInput = {
            startUrls: config.startUrls.map(url => ({ url })),
            maxRequestsPerCrawl: config.maxRequestsPerCrawl,
        };
        archive.append(JSON.stringify(sampleInput, null, 2), { name: 'storage/key_value_stores/default/INPUT.json' });
        
        await archive.finalize();
    } catch (error) {
        console.error('Error generating ZIP:', error);
        res.status(500).json({
            success: false,
            error: error.message,
        });
    }
});

// Preview main.js endpoint
app.post('/api/preview/main', (req, res) => {
    try {
        const config = parseConfig(req.body);
        const mainFile = generateMainFile(config);
        
        res.json({
            success: true,
            content: mainFile,
            language: config.language,
        });
    } catch (error) {
        console.error('Error generating preview:', error);
        res.status(500).json({
            success: false,
            error: error.message,
        });
    }
});

// Helper function to parse and validate config
function parseConfig(body) {
    const {
        startUrls = ['https://example.com'],
        pageFunctionType = 'cheerio',
        extractSelectors = [],
        followLinks = false,
        linkSelector = 'a[href]',
        domainRestriction = true,
        useApifyProxy = true,
        concurrency = 10,
        maxRequestsPerCrawl = 100,
        language = 'javascript',
    } = body;
    
    // Normalize startUrls
    const urls = Array.isArray(startUrls) 
        ? startUrls.map(item => typeof item === 'string' ? item : item.url || item)
        : [startUrls];
    
    // Parse extractSelectors if it's a string
    let selectors = extractSelectors;
    if (typeof extractSelectors === 'string') {
        try {
            selectors = JSON.parse(extractSelectors);
        } catch {
            selectors = [];
        }
    }
    
    return {
        startUrls: urls.filter(url => url && url.trim()),
        pageFunctionType,
        extractSelectors: Array.isArray(selectors) ? selectors : [],
        followLinks: Boolean(followLinks),
        linkSelector: linkSelector || 'a[href]',
        domainRestriction: Boolean(domainRestriction),
        useApifyProxy: Boolean(useApifyProxy),
        concurrency: parseInt(concurrency) || 10,
        maxRequestsPerCrawl: parseInt(maxRequestsPerCrawl) || 100,
        language,
    };
}

// Serve the main HTML page
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, '../public/index.html'));
});

// Start server
app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Web Scraper Template Generator running at http://localhost:${PORT}`);
    console.log(`📝 API endpoints:`);
    console.log(`   POST /api/generate     - Generate template files as JSON`);
    console.log(`   POST /api/generate/zip - Download template as ZIP`);
    console.log(`   POST /api/preview/main - Preview main.js file`);
});
