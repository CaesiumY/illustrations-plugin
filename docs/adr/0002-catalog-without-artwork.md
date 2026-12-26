# Ship a catalog, fetch the artwork on demand

Every **Source** permits redistribution, so we could bundle the files and work offline. We ship only names, search terms, URLs and hashes (about 50 KB) and fetch the chosen file when it is needed, because bundling would add over 5 MB to every install for artwork most users never open. Flowbite URLs are pinned to a commit; Open Doodles and Highlights sit on CDNs we do not control, so each file is checked against its recorded hash and refused if it changed. If one of those hosts disappears, bundling that source is the fallback.
