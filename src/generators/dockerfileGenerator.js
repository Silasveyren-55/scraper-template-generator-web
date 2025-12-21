/**
 * Generates the Dockerfile for the scraper template
 */

export function generateDockerfile(config) {
    const { pageFunctionType } = config;
    
    // Use appropriate base image based on crawler type
    const baseImage = pageFunctionType === 'cheerio' 
        ? 'apify/actor-node:20'
        : 'apify/actor-node-playwright-chrome:20';

    return `# Dockerfile for Generated Web Scraper
# Base image: ${baseImage}

FROM ${baseImage}

# Copy package files for dependency caching
COPY package*.json ./

# Install production dependencies only
RUN npm install --omit=dev --omit=optional \\
    && npm cache clean --force

# Copy source code
COPY . ./

# Set the entry point
CMD ["npm", "start"]
`;
}
