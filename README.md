# 🕷️ Web Scraper Template Generator

A web application that generates production-ready Apify actor templates for web scraping. Configure your scraper settings through an intuitive UI and download a complete, runnable actor template.

![Web Scraper Template Generator](https://img.shields.io/badge/Apify-Actor%20Generator-green)
![Node.js](https://img.shields.io/badge/Node.js-18%2B-brightgreen)
![License](https://img.shields.io/badge/License-ISC-blue)

## ✨ Features

- **Multiple Crawler Types**: Generate templates for CheerioCrawler (static sites), PuppeteerCrawler, or PlaywrightCrawler (dynamic sites)
- **Visual Selector Builder**: Define CSS selectors for data extraction through an intuitive interface
- **Link Following**: Optionally include pagination and link crawling logic
- **Proxy Support**: Built-in Apify Proxy configuration
- **Code Preview**: Real-time preview of generated code with syntax highlighting
- **ZIP Download**: Download complete actor templates ready for deployment
- **TypeScript Support**: Generate templates in JavaScript or TypeScript

## 🚀 Quick Start

### Prerequisites

- Node.js 18 or later
- npm or yarn

### Installation

```bash
# Clone the repository
git clone https://github.com/yourusername/scraper-template-generator-web.git

# Navigate to the project directory
cd scraper-template-generator-web

# Install dependencies
npm install

# Start the server
npm start
```

The application will be available at `http://localhost:3000`

## 📖 Usage

### Web Interface

1. **Enter Start URLs**: Add one or more URLs to begin scraping from
2. **Select Crawler Type**: Choose between CheerioCrawler, PlaywrightCrawler, or PuppeteerCrawler
3. **Define Selectors**: Add CSS selectors for the data you want to extract
4. **Configure Options**: Set concurrency, max requests, proxy settings, etc.
5. **Preview & Download**: Preview the generated code and download as a ZIP file

### API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/health` | GET | Health check |
| `/api/generate` | POST | Generate template files as JSON |
| `/api/generate/zip` | POST | Download template as ZIP |
| `/api/preview/main` | POST | Preview main.js file only |

### Example API Request

```bash
curl -X POST http://localhost:3000/api/generate \
  -H "Content-Type: application/json" \
  -d '{
    "startUrls": ["https://example.com"],
    "pageFunctionType": "cheerio",
    "extractSelectors": [
      {"name": "title", "selector": "h1", "attribute": "textContent"}
    ],
    "useApifyProxy": true,
    "concurrency": 10,
    "maxRequestsPerCrawl": 100
  }'
```

## 🛠️ Configuration Options

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `startUrls` | Array | Required | URLs to start scraping from |
| `pageFunctionType` | String | `"cheerio"` | Crawler type: `cheerio`, `puppeteer`, or `playwright` |
| `extractSelectors` | Array | `[]` | Data extraction selectors |
| `followLinks` | Boolean | `false` | Enable link following |
| `linkSelector` | String | `"a[href]"` | CSS selector for pagination links |
| `domainRestriction` | Boolean | `true` | Restrict to same domain |
| `useApifyProxy` | Boolean | `true` | Include proxy configuration |
| `concurrency` | Number | `10` | Max parallel requests |
| `maxRequestsPerCrawl` | Number | `100` | Max total requests |
| `language` | String | `"javascript"` | Output language |

## 📁 Generated Template Structure

```
actor-template/
├── src/
│   └── main.js           # Main scraper logic
├── .actor/
│   ├── actor.json        # Actor metadata
│   ├── input_schema.json # Input configuration
│   └── Dockerfile        # Container configuration
├── storage/
│   └── key_value_stores/
│       └── default/
│           └── INPUT.json # Sample input
├── package.json          # Dependencies
└── README.md             # Documentation
```

## 🚢 Deploying Generated Actors

After downloading the generated template:

```bash
# Extract the ZIP
unzip actor-template.zip
cd actor-template

# Install dependencies
npm install

# Test locally
apify run

# Deploy to Apify
apify login
apify push
```

## 🏗️ Project Structure

```
scraper-template-generator-web/
├── public/
│   └── index.html        # Frontend UI
├── src/
│   ├── server.js         # Express server
│   └── generators/       # Template generators
│       ├── mainGenerator.js
│       ├── inputSchemaGenerator.js
│       ├── readmeGenerator.js
│       ├── actorJsonGenerator.js
│       ├── dockerfileGenerator.js
│       └── packageJsonGenerator.js
├── package.json
└── README.md
```

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## 📄 License

This project is licensed under the ISC License.

## 🙏 Acknowledgments

- [Apify](https://apify.com/) - Web scraping and automation platform
- [Crawlee](https://crawlee.dev/) - Web scraping and browser automation library
- [Express.js](https://expressjs.com/) - Web framework for Node.js

---

Built with ❤️ by Manus AI
