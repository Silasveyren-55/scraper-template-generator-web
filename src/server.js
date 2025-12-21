/**
 * Web Scraper Template Generator - Web Server
 * 
 * Express.js server with API endpoints for generating scraper templates
 * AND real-time scraping execution
 */

import express from 'express';
import cors from 'cors';
import archiver from 'archiver';
import path from 'path';
import { fileURLToPath } from 'url';
import * as cheerio from 'cheerio';
import axios from 'axios';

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

// Store for active scraping jobs
const scrapingJobs = new Map();

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// Health check endpoint
app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ============================================
// REAL-TIME SCRAPING ENDPOINTS
// ============================================

// Start a new scraping job
app.post('/api/scrape/start', async (req, res) => {
    try {
        const config = parseConfig(req.body);
        const jobId = `job_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        
        // Initialize job state
        scrapingJobs.set(jobId, {
            status: 'running',
            config,
            results: [],
            errors: [],
            progress: {
                total: config.startUrls.length,
                completed: 0,
                failed: 0,
            },
            startedAt: new Date().toISOString(),
        });
        
        // Start scraping in background
        runScraper(jobId, config);
        
        res.json({
            success: true,
            jobId,
            message: 'Scraping job started',
        });
    } catch (error) {
        console.error('Error starting scrape:', error);
        res.status(500).json({
            success: false,
            error: error.message,
        });
    }
});

// Get job status and results
app.get('/api/scrape/status/:jobId', (req, res) => {
    const { jobId } = req.params;
    const job = scrapingJobs.get(jobId);
    
    if (!job) {
        return res.status(404).json({
            success: false,
            error: 'Job not found',
        });
    }
    
    res.json({
        success: true,
        ...job,
    });
});

// Stop a scraping job
app.post('/api/scrape/stop/:jobId', (req, res) => {
    const { jobId } = req.params;
    const job = scrapingJobs.get(jobId);
    
    if (!job) {
        return res.status(404).json({
            success: false,
            error: 'Job not found',
        });
    }
    
    job.status = 'stopped';
    job.stoppedAt = new Date().toISOString();
    
    res.json({
        success: true,
        message: 'Job stopped',
    });
});

// Quick scrape - single URL, immediate results
app.post('/api/scrape/quick', async (req, res) => {
    try {
        const { url, selectors = [] } = req.body;
        
        if (!url) {
            return res.status(400).json({
                success: false,
                error: 'URL is required',
            });
        }
        
        const result = await scrapeUrl(url, selectors);
        
        res.json({
            success: true,
            result,
        });
    } catch (error) {
        console.error('Error in quick scrape:', error);
        res.status(500).json({
            success: false,
            error: error.message,
        });
    }
});

// Background scraper function
async function runScraper(jobId, config) {
    const job = scrapingJobs.get(jobId);
    if (!job) return;
    
    const { startUrls, extractSelectors, maxRequestsPerCrawl, concurrency } = config;
    const urlsToScrape = [...startUrls];
    const visited = new Set();
    let requestCount = 0;
    
    // Process URLs with concurrency limit
    const processUrl = async (url) => {
        if (job.status !== 'running') return;
        if (visited.has(url)) return;
        if (maxRequestsPerCrawl > 0 && requestCount >= maxRequestsPerCrawl) return;
        
        visited.add(url);
        requestCount++;
        
        try {
            const result = await scrapeUrl(url, extractSelectors);
            job.results.push(result);
            job.progress.completed++;
        } catch (error) {
            job.errors.push({
                url,
                error: error.message,
                timestamp: new Date().toISOString(),
            });
            job.progress.failed++;
        }
    };
    
    // Process in batches based on concurrency
    const batchSize = Math.min(concurrency, 5); // Limit to 5 concurrent requests
    
    for (let i = 0; i < urlsToScrape.length; i += batchSize) {
        if (job.status !== 'running') break;
        
        const batch = urlsToScrape.slice(i, i + batchSize);
        await Promise.all(batch.map(url => processUrl(url)));
    }
    
    // Mark job as complete
    if (job.status === 'running') {
        job.status = 'completed';
        job.completedAt = new Date().toISOString();
    }
}

// Scrape a single URL
async function scrapeUrl(url, selectors = []) {
    const startTime = Date.now();
    
    // Fetch the page
    const response = await axios.get(url, {
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.5',
        },
        timeout: 30000,
        maxRedirects: 5,
    });
    
    const $ = cheerio.load(response.data);
    
    // Extract data based on selectors
    const extractedData = {};
    
    if (selectors && selectors.length > 0) {
        for (const sel of selectors) {
            const { name, selector, attribute = 'textContent', multiple = false } = sel;
            
            if (multiple) {
                extractedData[name] = $(selector).map((_, el) => {
                    return extractAttribute($, $(el), attribute);
                }).get();
            } else {
                const element = $(selector).first();
                extractedData[name] = extractAttribute($, element, attribute);
            }
        }
    } else {
        // Default extraction if no selectors provided
        extractedData.title = $('title').text().trim();
        extractedData.h1 = $('h1').first().text().trim();
        extractedData.description = $('meta[name="description"]').attr('content') || '';
        extractedData.links = $('a[href]').map((_, el) => ({
            text: $(el).text().trim(),
            href: $(el).attr('href'),
        })).get().slice(0, 20);
    }
    
    return {
        url,
        statusCode: response.status,
        extractedData,
        scrapedAt: new Date().toISOString(),
        responseTime: Date.now() - startTime,
    };
}

// Helper to extract attribute value
function extractAttribute($, element, attribute) {
    if (!element || element.length === 0) return '';
    
    switch (attribute) {
        case 'textContent':
        case 'text':
            return element.text().trim();
        case 'html':
        case 'innerHTML':
            return element.html();
        case 'outerHTML':
            return $.html(element);
        default:
            return element.attr(attribute) || '';
    }
}

// ============================================
// TEMPLATE GENERATION ENDPOINTS
// ============================================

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
    let urls;
    if (typeof startUrls === 'string') {
        urls = startUrls.split('\n').map(u => u.trim()).filter(u => u);
    } else if (Array.isArray(startUrls)) {
        urls = startUrls.map(item => typeof item === 'string' ? item : item.url || item).filter(u => u);
    } else {
        urls = ['https://example.com'];
    }
    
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
    console.log(`   POST /api/generate      - Generate template files as JSON`);
    console.log(`   POST /api/generate/zip  - Download template as ZIP`);
    console.log(`   POST /api/scrape/start  - Start real-time scraping job`);
    console.log(`   GET  /api/scrape/status - Get scraping job status`);
    console.log(`   POST /api/scrape/quick  - Quick single-URL scrape`);
});
