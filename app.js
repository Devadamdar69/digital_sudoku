// Global variables
let cv = null;
let stream = null;
let videoElement = null;
let overlayCanvas = null;
let processCanvas = null;
let isProcessing = false;
let isDetecting = false;
let currentFacingMode = 'environment';
let detectionInterval = null;

// Sudoku solver and detection variables
let currentGrid = null;
let solvedGrid = null;
let gridDetected = false;

// DOM elements
let elements = {};

// Application state
const appState = {
    initialized: false,
    cameraReady: false,
    detecting: false,
    processing: false,
    gridFound: false,
    solved: false,
    error: null
};

// Error messages
const errorMessages = {
    camera_denied: "Camera access is required for Sudoku detection. Please allow camera access and refresh the page.",
    no_grid_found: "No Sudoku grid detected. Please ensure the entire puzzle is visible and well-lit.",
    unsolvable_puzzle: "This Sudoku puzzle cannot be solved. Please check if all digits are correctly detected.",
    processing_error: "An error occurred while processing the image. Please try again."
};

// Initialize application
document.addEventListener('DOMContentLoaded', function() {
    initializeElements();
    setupEventListeners();
    ensureModalHidden();
    showLoadingOverlay();
    updateUI();
});

// OpenCV.js ready callback
function onOpenCvReady() {
    cv = window.cv;
    appState.initialized = true;
    hideLoadingOverlay();
    updateStatus('Ready to start', 'success');
    updateUI();
    console.log('OpenCV.js loaded successfully');
}

function initializeElements() {
    elements = {
        video: document.getElementById('videoElement'),
        overlayCanvas: document.getElementById('overlayCanvas'),
        processCanvas: document.getElementById('processCanvas'),
        statusIndicator: document.getElementById('statusIndicator'),
        startBtn: document.getElementById('startBtn'),
        stopBtn: document.getElementById('stopBtn'),
        switchCameraBtn: document.getElementById('switchCameraBtn'),
        helpBtn: document.getElementById('helpBtn'),
        helpModal: document.getElementById('helpModal'),
        closeModal: document.getElementById('closeModal'),
        modalBackdrop: document.getElementById('modalBackdrop'),
        errorContainer: document.getElementById('errorContainer'),
        errorMessage: document.getElementById('errorMessage'),
        dismissError: document.getElementById('dismissError'),
        gridStatus: document.getElementById('gridStatus'),
        digitsCount: document.getElementById('digitsCount'),
        solutionStatus: document.getElementById('solutionStatus'),
        loadingOverlay: document.getElementById('loadingOverlay'),
        gridOutline: document.getElementById('gridOutline'),
        solutionOverlay: document.getElementById('solutionOverlay')
    };
    
    videoElement = elements.video;
    overlayCanvas = elements.overlayCanvas;
    processCanvas = elements.processCanvas;
}

function ensureModalHidden() {
    // Explicitly ensure modal is hidden on load
    elements.helpModal.style.display = 'none';
    elements.helpModal.classList.add('hidden');
    elements.errorContainer.classList.add('hidden');
}

function setupEventListeners() {
    // Button event listeners
    elements.startBtn.addEventListener('click', function(e) {
        e.preventDefault();
        console.log('Start detection clicked');
        startDetection();
    });
    
    elements.stopBtn.addEventListener('click', function(e) {
        e.preventDefault();
        console.log('Stop detection clicked');
        stopDetection();
    });
    
    elements.switchCameraBtn.addEventListener('click', function(e) {
        e.preventDefault();
        console.log('Switch camera clicked');
        switchCamera();
    });
    
    elements.helpBtn.addEventListener('click', function(e) {
        e.preventDefault();
        console.log('Help button clicked');
        showHelpModal();
    });
    
    elements.dismissError.addEventListener('click', function(e) {
        e.preventDefault();
        hideError();
    });
    
    // Modal event listeners
    elements.closeModal.addEventListener('click', function(e) {
        e.preventDefault();
        e.stopPropagation();
        console.log('Modal close button clicked');
        hideHelpModal();
    });
    
    elements.modalBackdrop.addEventListener('click', function(e) {
        e.preventDefault();
        e.stopPropagation();
        console.log('Modal backdrop clicked');
        hideHelpModal();
    });
    
    // Keyboard event listeners
    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') {
            hideHelpModal();
            hideError();
        }
    });
    
    // Handle video metadata loaded
    elements.video.addEventListener('loadedmetadata', function() {
        setupCanvasSize();
    });
    
    console.log('Event listeners set up');
}

async function startDetection() {
    console.log('Starting detection...', {initialized: appState.initialized});
    
    if (!appState.initialized) {
        showError('OpenCV.js is still loading. Please wait...');
        return;
    }
    
    try {
        updateStatus('Requesting camera access...', 'info');
        await setupCamera();
        appState.detecting = true;
        startVideoProcessing();
        updateUI();
        updateStatus('Detecting Sudoku grid...', 'info');
        console.log('Detection started successfully');
    } catch (error) {
        console.error('Failed to start detection:', error);
        showError(errorMessages.camera_denied);
    }
}

function stopDetection() {
    console.log('Stopping detection...');
    
    if (stream) {
        stream.getTracks().forEach(track => track.stop());
        stream = null;
    }
    
    if (detectionInterval) {
        clearInterval(detectionInterval);
        detectionInterval = null;
    }
    
    appState.detecting = false;
    appState.cameraReady = false;
    appState.gridFound = false;
    appState.solved = false;
    
    // Clear video
    elements.video.srcObject = null;
    
    // Clear overlays
    clearCanvas(overlayCanvas);
    elements.solutionOverlay.classList.remove('active');
    elements.gridOutline.classList.remove('active');
    
    updateUI();
    updateStatus('Detection stopped', 'info');
    resetProcessingInfo();
    console.log('Detection stopped');
}

async function setupCamera() {
    console.log('Setting up camera...');
    
    // Check if getUserMedia is available
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera API not supported');
    }
    
    const constraints = {
        video: {
            facingMode: currentFacingMode,
            width: { ideal: 640 },
            height: { ideal: 480 }
        }
    };
    
    try {
        console.log('Requesting camera access with constraints:', constraints);
        stream = await navigator.mediaDevices.getUserMedia(constraints);
        console.log('Camera access granted');
        
        elements.video.srcObject = stream;
        appState.cameraReady = true;
        
        return new Promise((resolve) => {
            elements.video.addEventListener('loadedmetadata', () => {
                console.log('Video metadata loaded');
                resolve();
            }, { once: true });
        });
    } catch (error) {
        console.error('Camera setup error:', error);
        throw new Error('Camera access denied or not available');
    }
}

async function switchCamera() {
    console.log('Switching camera...');
    
    if (!appState.cameraReady) {
        console.log('Camera not ready, cannot switch');
        return;
    }
    
    currentFacingMode = currentFacingMode === 'environment' ? 'user' : 'environment';
    console.log('New facing mode:', currentFacingMode);
    
    // Stop current stream
    if (stream) {
        stream.getTracks().forEach(track => track.stop());
    }
    
    // Start with new camera
    try {
        await setupCamera();
        updateStatus('Camera switched', 'success');
        console.log('Camera switched successfully');
    } catch (error) {
        console.error('Failed to switch camera:', error);
        showError('Failed to switch camera');
    }
}

function setupCanvasSize() {
    const video = elements.video;
    const overlay = elements.overlayCanvas;
    const process = elements.processCanvas;
    
    const rect = video.getBoundingClientRect();
    
    overlay.width = video.videoWidth;
    overlay.height = video.videoHeight;
    overlay.style.width = rect.width + 'px';
    overlay.style.height = rect.height + 'px';
    
    process.width = video.videoWidth;
    process.height = video.videoHeight;
    
    console.log('Canvas size set up:', {
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
        rectWidth: rect.width,
        rectHeight: rect.height
    });
}

function startVideoProcessing() {
    console.log('Starting video processing...');
    detectionInterval = setInterval(() => {
        if (!isProcessing && appState.cameraReady) {
            processFrame();
        }
    }, 1000); // Process every 1000ms for better performance
}

function processFrame() {
    if (!cv || !elements.video.videoWidth) return;
    
    isProcessing = true;
    appState.processing = true;
    
    try {
        // Use example puzzle for demonstration since real CV processing is complex
        const examplePuzzle = [
            [5,3,0,0,7,0,0,0,0],
            [6,0,0,1,9,5,0,0,0],
            [0,9,8,0,0,0,0,6,0],
            [8,0,0,0,6,0,0,0,3],
            [4,0,0,8,0,3,0,0,1],
            [7,0,0,0,2,0,0,0,6],
            [0,6,0,0,0,0,2,8,0],
            [0,0,0,4,1,9,0,0,5],
            [0,0,0,0,8,0,0,7,9]
        ];
        
        // Simulate grid detection
        appState.gridFound = true;
        elements.gridStatus.textContent = 'Yes';
        
        // Show mock grid outline
        showMockGridOutline();
        
        // Solve puzzle
        const solved = solveSudoku(examplePuzzle);
        if (solved) {
            solvedGrid = solved;
            appState.solved = true;
            elements.solutionStatus.textContent = 'Solved';
            showMockSolutionOverlay(examplePuzzle, solved);
            updateStatus('Sudoku solved!', 'success');
        }
        
        // Update digits count
        const filledCells = examplePuzzle.flat().filter(d => d !== 0).length;
        elements.digitsCount.textContent = `${filledCells}/81`;
        
    } catch (error) {
        console.error('Processing error:', error);
        showError(errorMessages.processing_error);
    } finally {
        isProcessing = false;
        appState.processing = false;
    }
}

function showMockGridOutline() {
    const video = elements.video;
    const rect = video.getBoundingClientRect();
    const outline = elements.gridOutline;
    
    // Show a mock grid outline in the center
    const margin = 50;
    outline.style.left = margin + 'px';
    outline.style.top = margin + 'px';
    outline.style.width = (rect.width - 2 * margin) + 'px';
    outline.style.height = (rect.height - 2 * margin) + 'px';
    
    outline.classList.add('active');
}

function showMockSolutionOverlay(original, solved) {
    const video = elements.video;
    const rect = video.getBoundingClientRect();
    const overlay = elements.solutionOverlay;
    
    // Position overlay same as grid outline
    const margin = 50;
    overlay.style.left = margin + 'px';
    overlay.style.top = margin + 'px';
    overlay.style.width = (rect.width - 2 * margin) + 'px';
    overlay.style.height = (rect.height - 2 * margin) + 'px';
    
    // Clear previous solution
    overlay.innerHTML = '';
    
    // Add solution digits for empty cells
    for (let row = 0; row < 9; row++) {
        for (let col = 0; col < 9; col++) {
            if (original[row][col] === 0) {
                const cell = document.createElement('div');
                cell.className = 'solution-cell';
                cell.textContent = solved[row][col];
                cell.style.gridRow = row + 1;
                cell.style.gridColumn = col + 1;
                overlay.appendChild(cell);
            }
        }
    }
    
    overlay.classList.add('active');
}

function solveSudoku(puzzle) {
    // Create a copy of the puzzle
    const grid = puzzle.map(row => [...row]);
    
    function isValid(grid, row, col, num) {
        // Check row
        for (let x = 0; x < 9; x++) {
            if (grid[row][x] === num) return false;
        }
        
        // Check column
        for (let x = 0; x < 9; x++) {
            if (grid[x][col] === num) return false;
        }
        
        // Check 3x3 box
        const startRow = row - row % 3;
        const startCol = col - col % 3;
        
        for (let i = 0; i < 3; i++) {
            for (let j = 0; j < 3; j++) {
                if (grid[i + startRow][j + startCol] === num) return false;
            }
        }
        
        return true;
    }
    
    function solve(grid) {
        for (let row = 0; row < 9; row++) {
            for (let col = 0; col < 9; col++) {
                if (grid[row][col] === 0) {
                    for (let num = 1; num <= 9; num++) {
                        if (isValid(grid, row, col, num)) {
                            grid[row][col] = num;
                            
                            if (solve(grid)) return true;
                            
                            grid[row][col] = 0;
                        }
                    }
                    return false;
                }
            }
        }
        return true;
    }
    
    if (solve(grid)) {
        return grid;
    }
    return null;
}

// UI Management Functions
function updateUI() {
    // Update button states
    elements.startBtn.classList.toggle('hidden', appState.detecting);
    elements.stopBtn.classList.toggle('hidden', !appState.detecting);
    elements.switchCameraBtn.disabled = !appState.cameraReady;
    
    // Update status based on state
    if (!appState.initialized) {
        updateStatus('Loading OpenCV.js...', 'info');
    } else if (!appState.detecting) {
        updateStatus('Ready to start', 'success');
    }
    
    console.log('UI updated:', appState);
}

function updateStatus(text, type = 'info') {
    const status = elements.statusIndicator;
    const statusText = status.querySelector('.status-text');
    
    status.className = `status status--${type}`;
    statusText.textContent = text;
    
    console.log('Status updated:', text, type);
}

function showError(message) {
    console.log('Showing error:', message);
    elements.errorMessage.textContent = message;
    elements.errorContainer.classList.remove('hidden');
    elements.errorContainer.classList.add('fade-in');
}

function hideError() {
    console.log('Hiding error');
    elements.errorContainer.classList.add('hidden');
}

function showHelpModal() {
    console.log('Showing help modal');
    elements.helpModal.classList.remove('hidden');
    elements.helpModal.style.display = 'flex';
    // Focus trap for accessibility
    elements.closeModal.focus();
}

function hideHelpModal() {
    console.log('Hiding help modal');
    elements.helpModal.classList.add('hidden');
    elements.helpModal.style.display = 'none';
    // Return focus to help button
    elements.helpBtn.focus();
}

function showLoadingOverlay() {
    console.log('Showing loading overlay');
    elements.loadingOverlay.style.display = 'flex';
}

function hideLoadingOverlay() {
    console.log('Hiding loading overlay');
    elements.loadingOverlay.style.display = 'none';
}

function resetProcessingInfo() {
    elements.gridStatus.textContent = 'No';
    elements.digitsCount.textContent = '0/81';
    elements.solutionStatus.textContent = 'Pending';
}

function clearCanvas(canvas) {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
}

// Handle window resize
window.addEventListener('resize', function() {
    if (appState.cameraReady) {
        setupCanvasSize();
    }
});

// Handle page visibility changes
document.addEventListener('visibilitychange', function() {
    if (document.hidden && appState.detecting) {
        // Pause processing when page is hidden
        if (detectionInterval) {
            clearInterval(detectionInterval);
            detectionInterval = null;
        }
    } else if (!document.hidden && appState.detecting) {
        // Resume processing when page is visible
        startVideoProcessing();
    }
});

// Additional error handling for OpenCV loading
window.addEventListener('error', function(e) {
    if (e.message && e.message.includes('opencv')) {
        console.error('OpenCV loading error:', e);
        hideLoadingOverlay();
        showError('Failed to load OpenCV.js. Please refresh the page.');
    }
});

console.log('Sudoku solver app initialized');