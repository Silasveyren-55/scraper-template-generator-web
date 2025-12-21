/**
 * Web Scraper Tool - Complete Scraping Platform
 * 
 * Features:
 * - Real-time web scraping
 * - Export to JSON/CSV
 * - Pagination support
 * - Save/load configurations
 * - Full API access
 */

import express from 'express';
import cors from 'cors';
import archiver from 'archiver';
import path from 'path';
import fs from 'fs';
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

// Data storage
const scrapingJobs = new Map();
const savedConfigs = new Map();
const dataDir = path.join(__dirname, '../data');

// Ensure data directory exists
if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
}

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, '../public')));

// ============================================
// HEALTH & STATUS
// ============================================

app.get('/api/health', (req, res) => {
    res.json({ 
        status: 'ok', 
        timestamp: new Date().toISOString(),
        activeJobs: scrapingJobs.size,
        savedConfigs: savedConfigs.size,
    });
});

// ============================================
// CORE SCRAPING API
// ============================================

// Quick scrape - single URL, immediate results
app.post('/api/scrape', async (req, res) => {
    try {
        const { 
            url, 
            urls,
            selectors = [], 
            followPagination = false,
            paginationSelector = '',
            maxPages = 10,
            delay = 500,
        } = req.body;
        
        // Support both single url and multiple urls
        const targetUrls = urls || (url ? [url] : []);
        
        if (targetUrls.length === 0) {
            return res.status(400).json({
                success: false,
                error: 'At least one URL is required',
            });
        }
        
        const results = [];
        const errors = [];
        const allData = [];
        
        for (const targetUrl of targetUrls) {
            try {
                // Scrape the URL with optional pagination
                const pageResults = await scrapeWithPagination(
                    targetUrl, 
                    selectors, 
                    followPagination, 
                    paginationSelector, 
                    maxPages,
                    delay
                );
                
                results.push(...pageResults);
                
                // Flatten extracted data for export
                pageResults.forEach(r => {
                    if (r.extractedData) {
                        allData.push({
                            url: r.url,
                            ...flattenData(r.extractedData),
                            scrapedAt: r.scrapedAt,
                        });
                    }
                });
            } catch (error) {
                errors.push({
                    url: targetUrl,
                    error: error.message,
                });
            }
        }
        
        res.json({
            success: true,
            totalPages: results.length,
            totalErrors: errors.length,
            results,
            errors,
            exportData: allData,
        });
    } catch (error) {
        console.error('Scrape error:', error);
        res.status(500).json({
            success: false,
            error: error.message,
        });
    }
});

// Start async scraping job
app.post('/api/scrape/start', async (req, res) => {
    try {
        const config = req.body;
        const jobId = `job_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        
        // Initialize job
        const job = {
            id: jobId,
            status: 'running',
            config,
            results: [],
            errors: [],
            exportData: [],
            progress: {
                total: 0,
                completed: 0,
                failed: 0,
            },
            startedAt: new Date().toISOString(),
        };
        
        scrapingJobs.set(jobId, job);
        
        // Run scraper in background
        runScraperJob(jobId);
        
        res.json({
            success: true,
            jobId,
            message: 'Scraping job started',
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message,
        });
    }
});

// Get job status
app.get('/api/scrape/status/:jobId', (req, res) => {
    const job = scrapingJobs.get(req.params.jobId);
    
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

// Stop job
app.post('/api/scrape/stop/:jobId', (req, res) => {
    const job = scrapingJobs.get(req.params.jobId);
    
    if (!job) {
        return res.status(404).json({
            success: false,
            error: 'Job not found',
        });
    }
    
    job.status = 'stopped';
    job.stoppedAt = new Date().toISOString();
    
    res.json({ success: true, message: 'Job stopped' });
});

// ============================================
// EXPORT API
// ============================================

// Export as JSON
app.post('/api/export/json', (req, res) => {
    try {
        const { data, filename = 'scraped-data' } = req.body;
        
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}.json"`);
        res.send(JSON.stringify(data, null, 2));
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// Export as CSV
app.post('/api/export/csv', (req, res) => {
    try {
        const { data, filename = 'scraped-data' } = req.body;
        
        if (!Array.isArray(data) || data.length === 0) {
            return res.status(400).json({ success: false, error: 'No data to export' });
        }
        
        const csv = convertToCSV(data);
        
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
        res.send(csv);
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// Export job results
app.get('/api/export/:jobId/:format', (req, res) => {
    const { jobId, format } = req.params;
    const job = scrapingJobs.get(jobId);
    
    if (!job) {
        return res.status(404).json({ success: false, error: 'Job not found' });
    }
    
    const data = job.exportData;
    const filename = `scrape-${jobId}`;
    
    if (format === 'json') {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}.json"`);
        res.send(JSON.stringify(data, null, 2));
    } else if (format === 'csv') {
        const csv = convertToCSV(data);
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
        res.send(csv);
    } else {
        res.status(400).json({ success: false, error: 'Invalid format. Use json or csv' });
    }
});

// ============================================
// CONFIGURATION API
// ============================================

// Save configuration
app.post('/api/config/save', (req, res) => {
    try {
        const { name, config } = req.body;
        
        if (!name) {
            return res.status(400).json({ success: false, error: 'Configuration name is required' });
        }
        
        const configId = `config_${Date.now()}`;
        const savedConfig = {
            id: configId,
            name,
            config,
            createdAt: new Date().toISOString(),
        };
        
        savedConfigs.set(configId, savedConfig);
        
        // Also save to file for persistence
        const configFile = path.join(dataDir, 'configs.json');
        const allConfigs = Array.from(savedConfigs.values());
        fs.writeFileSync(configFile, JSON.stringify(allConfigs, null, 2));
        
        res.json({ success: true, configId, message: 'Configuration saved' });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// List configurations
app.get('/api/config/list', (req, res) => {
    const configs = Array.from(savedConfigs.values()).map(c => ({
        id: c.id,
        name: c.name,
        createdAt: c.createdAt,
    }));
    
    res.json({ success: true, configs });
});

// Get configuration
app.get('/api/config/:configId', (req, res) => {
    const config = savedConfigs.get(req.params.configId);
    
    if (!config) {
        return res.status(404).json({ success: false, error: 'Configuration not found' });
    }
    
    res.json({ success: true, ...config });
});

// Delete configuration
app.delete('/api/config/:configId', (req, res) => {
    const deleted = savedConfigs.delete(req.params.configId);
    
    if (!deleted) {
        return res.status(404).json({ success: false, error: 'Configuration not found' });
    }
    
    // Update file
    const configFile = path.join(dataDir, 'configs.json');
    const allConfigs = Array.from(savedConfigs.values());
    fs.writeFileSync(configFile, JSON.stringify(allConfigs, null, 2));
    
    res.json({ success: true, message: 'Configuration deleted' });
});

// ============================================
// TEMPLATE GENERATION API
// ============================================

app.post('/api/generate', (req, res) => {
    try {
        const config = parseGeneratorConfig(req.body);
        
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
        });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

app.post('/api/generate/zip', async (req, res) => {
    try {
        const config = parseGeneratorConfig(req.body);
        
        const mainFile = generateMainFile(config);
        const inputSchema = generateInputSchema(config);
        const readme = generateReadme(config);
        const actorJson = generateActorJson(config);
        const dockerfile = generateDockerfile(config);
        const packageJson = generatePackageJson(config);
        
        const fileExtension = config.language === 'typescript' ? 'ts' : 'js';
        
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', 'attachment; filename=actor-template.zip');
        
        const archive = archiver('zip', { zlib: { level: 9 } });
        archive.pipe(res);
        
        archive.append(mainFile, { name: `src/main.${fileExtension}` });
        archive.append(JSON.stringify(inputSchema, null, 2), { name: '.actor/input_schema.json' });
        archive.append(JSON.stringify(actorJson, null, 2), { name: '.actor/actor.json' });
        archive.append(dockerfile, { name: '.actor/Dockerfile' });
        archive.append(JSON.stringify(packageJson, null, 2), { name: 'package.json' });
        archive.append(readme, { name: 'README.md' });
        
        await archive.finalize();
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// ============================================
// HELPER FUNCTIONS
// ============================================

async function scrapeWithPagination(startUrl, selectors, followPagination, paginationSelector, maxPages, delay) {
    const results = [];
    let currentUrl = startUrl;
    let pageCount = 0;
    const visited = new Set();
    
    while (currentUrl && pageCount < maxPages) {
        if (visited.has(currentUrl)) break;
        visited.add(currentUrl);
        
        try {
            const result = await scrapeUrl(currentUrl, selectors);
            results.push(result);
            pageCount++;
            
            // Check for next page
            if (followPagination && paginationSelector && pageCount < maxPages) {
                const $ = cheerio.load(result._html || '');
                const nextLink = $(paginationSelector).attr('href');
                
                if (nextLink) {
                    // Handle relative URLs
                    currentUrl = new URL(nextLink, currentUrl).href;
                    
                    // Add delay between requests
                    if (delay > 0) {
                        await new Promise(resolve => setTimeout(resolve, delay));
                    }
                } else {
                    currentUrl = null;
                }
            } else {
                currentUrl = null;
            }
        } catch (error) {
            results.push({
                url: currentUrl,
                error: error.message,
                scrapedAt: new Date().toISOString(),
            });
            break;
        }
    }
    
    return results;
}

async function scrapeUrl(url, selectors = []) {
    const startTime = Date.now();
    
    const response = await axios.get(url, {
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.5',
            'Accept-Encoding': 'gzip, deflate',
            'Connection': 'keep-alive',
        },
        timeout: 30000,
        maxRedirects: 5,
    });
    
    const $ = cheerio.load(response.data);
    const extractedData = {};
    
    if (selectors && selectors.length > 0) {
        for (const sel of selectors) {
            const { name, selector, attribute = 'textContent', multiple = false } = sel;
            
            try {
                if (multiple) {
                    extractedData[name] = $(selector).map((_, el) => {
                        return extractAttribute($, $(el), attribute);
                    }).get().filter(v => v);
                } else {
                    const element = $(selector).first();
                    extractedData[name] = extractAttribute($, element, attribute);
                }
            } catch (e) {
                extractedData[name] = null;
            }
        }
    } else {
        // Default extraction
        extractedData.title = $('title').text().trim();
        extractedData.h1 = $('h1').first().text().trim();
        extractedData.description = $('meta[name="description"]').attr('content') || '';
    }
    
    return {
        url,
        statusCode: response.status,
        extractedData,
        scrapedAt: new Date().toISOString(),
        responseTime: Date.now() - startTime,
        _html: response.data, // Keep for pagination
    };
}

function extractAttribute($, element, attribute) {
    if (!element || element.length === 0) return '';
    
    switch (attribute) {
        case 'textContent':
        case 'text':
            return element.text().trim();
        case 'html':
        case 'innerHTML':
            return element.html();
        default:
            return element.attr(attribute) || '';
    }
}

function flattenData(data) {
    const flat = {};
    
    for (const [key, value] of Object.entries(data)) {
        if (Array.isArray(value)) {
            flat[key] = value.join(' | ');
            flat[`${key}_count`] = value.length;
        } else {
            flat[key] = value;
        }
    }
    
    return flat;
}

function convertToCSV(data) {
    if (!Array.isArray(data) || data.length === 0) return '';
    
    // Get all unique keys
    const keys = [...new Set(data.flatMap(obj => Object.keys(obj)))];
    
    // Header row
    const header = keys.map(k => `"${k}"`).join(',');
    
    // Data rows
    const rows = data.map(obj => {
        return keys.map(key => {
            let value = obj[key];
            if (value === null || value === undefined) value = '';
            if (typeof value === 'object') value = JSON.stringify(value);
            // Escape quotes and wrap in quotes
            return `"${String(value).replace(/"/g, '""')}"`;
        }).join(',');
    });
    
    return [header, ...rows].join('\n');
}

async function runScraperJob(jobId) {
    const job = scrapingJobs.get(jobId);
    if (!job) return;
    
    const { 
        urls = [], 
        url,
        selectors = [], 
        followPagination = false,
        paginationSelector = '',
        maxPages = 10,
        delay = 500,
        concurrency = 3,
    } = job.config;
    
    const targetUrls = urls.length > 0 ? urls : (url ? [url] : []);
    job.progress.total = targetUrls.length;
    
    // Process URLs
    for (let i = 0; i < targetUrls.length; i++) {
        if (job.status !== 'running') break;
        
        const targetUrl = targetUrls[i];
        
        try {
            const pageResults = await scrapeWithPagination(
                targetUrl,
                selectors,
                followPagination,
                paginationSelector,
                maxPages,
                delay
            );
            
            job.results.push(...pageResults);
            
            // Add to export data
            pageResults.forEach(r => {
                if (r.extractedData) {
                    job.exportData.push({
                        url: r.url,
                        ...flattenData(r.extractedData),
                        scrapedAt: r.scrapedAt,
                    });
                }
            });
            
            job.progress.completed++;
        } catch (error) {
            job.errors.push({
                url: targetUrl,
                error: error.message,
                timestamp: new Date().toISOString(),
            });
            job.progress.failed++;
        }
        
        // Delay between URLs
        if (delay > 0 && i < targetUrls.length - 1) {
            await new Promise(resolve => setTimeout(resolve, delay));
        }
    }
    
    if (job.status === 'running') {
        job.status = 'completed';
        job.completedAt = new Date().toISOString();
    }
}

function parseGeneratorConfig(body) {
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
    
    let urls;
    if (typeof startUrls === 'string') {
        urls = startUrls.split('\n').map(u => u.trim()).filter(u => u);
    } else if (Array.isArray(startUrls)) {
        urls = startUrls.map(item => typeof item === 'string' ? item : item.url || item).filter(u => u);
    } else {
        urls = ['https://example.com'];
    }
    
    let selectors = extractSelectors;
    if (typeof extractSelectors === 'string') {
        try {
            selectors = JSON.parse(extractSelectors);
        } catch {
            selectors = [];
        }
    }
    
    return {
        startUrls: urls,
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

// Load saved configs on startup
function loadSavedConfigs() {
    const configFile = path.join(dataDir, 'configs.json');
    if (fs.existsSync(configFile)) {
        try {
            const configs = JSON.parse(fs.readFileSync(configFile, 'utf8'));
            configs.forEach(c => savedConfigs.set(c.id, c));
            console.log(`📁 Loaded ${configs.length} saved configurations`);
        } catch (e) {
            console.error('Error loading configs:', e.message);
        }
    }
}

// Serve main page
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, '../public/index.html'));
});

// Start server
loadSavedConfigs();
app.listen(PORT, '0.0.0.0', () => {
    console.log(`\n🕷️  Web Scraper Tool running at http://localhost:${PORT}\n`);
    console.log('📡 API Endpoints:');
    console.log('   POST /api/scrape          - Scrape URLs (sync)');
    console.log('   POST /api/scrape/start    - Start async scraping job');
    console.log('   GET  /api/scrape/status   - Get job status');
    console.log('   POST /api/export/json     - Export data as JSON');
    console.log('   POST /api/export/csv      - Export data as CSV');
    console.log('   POST /api/config/save     - Save configuration');
    console.log('   GET  /api/config/list     - List configurations');
    console.log('   POST /api/generate        - Generate Apify template\n');
});
