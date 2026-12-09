function initializeMobileMenu() {
    // Get sidebar container
    const sidebarContainer = document.querySelector('.sidebar_container');

    if (!sidebarContainer) {
        console.error('Sidebar container not found');
        return;
    }

    // Create mobile menu toggle button with arrow
    const menuToggle = document.createElement('button');
    menuToggle.className = 'mobile-menu-toggle';
    menuToggle.innerHTML = '<i class="fas fa-arrow-right"></i>';
    
    // Check if we're on the roads page - handle trailing slashes and query params
    const currentPath = window.location.pathname;
    const isRoadsPage = currentPath === '/roads' || currentPath === '/roads/';
    
    // Set appropriate aria-label based on page
    const openLabel = isRoadsPage ? 'Tap to open menu' : 'Swipe right to open menu';
    const closeLabel = isRoadsPage ? 'Tap to close menu' : 'Swipe left to close menu';
    
    menuToggle.setAttribute('aria-label', openLabel);

    // Add arrow to sidebar container (embedded in nav menu)
    sidebarContainer.appendChild(menuToggle);

    // Toggle menu function
    function toggleMenu() {
        const isActive = sidebarContainer.classList.contains('active');

        if (isActive) {
            // Close menu
            sidebarContainer.classList.remove('active');
            menuToggle.innerHTML = '<i class="fas fa-arrow-right"></i>';
            menuToggle.setAttribute('aria-label', openLabel);
            menuToggle.classList.remove('clear');
        } else {
            // Open menu
            sidebarContainer.classList.add('active');
            menuToggle.innerHTML = '<i class="fas fa-arrow-left"></i>';
            menuToggle.setAttribute('aria-label', closeLabel);
            menuToggle.classList.add('clear');
        }
    }

    // Event listeners
    menuToggle.addEventListener('click', toggleMenu);

    // Swipe gesture support - disabled on /roads page to avoid conflicts with map interaction
    if (!isRoadsPage) {
        const SWIPE_OPEN_MIN_DISTANCE_PX = 72;
        const SWIPE_CLOSE_MIN_DISTANCE_PX = 50;
        const SWIPE_OPEN_EDGE_MAX_X_PX = 28;
        const SWIPE_HORIZONTAL_RATIO = 1.25;
        let touchStartX = 0;
        let touchStartY = 0;
        let touchEndX = 0;
        let touchEndY = 0;

        function handleSwipe() {
            const swipeDistanceX = touchEndX - touchStartX;
            const swipeDistanceY = Math.abs(touchEndY - touchStartY);
            const isMostlyHorizontal = Math.abs(swipeDistanceX) > swipeDistanceY * SWIPE_HORIZONTAL_RATIO;
            const isActive = sidebarContainer.classList.contains('active');

            if (!isMostlyHorizontal) {
                return;
            }

            const openedFromLeftEdge = touchStartX <= SWIPE_OPEN_EDGE_MAX_X_PX;

            // Swipe right to open from the left edge only
            if (swipeDistanceX > SWIPE_OPEN_MIN_DISTANCE_PX && !isActive && openedFromLeftEdge) {
                toggleMenu();
            }
            // Swipe left to close (minimum 50px swipe)
            else if (swipeDistanceX < -SWIPE_CLOSE_MIN_DISTANCE_PX && isActive) {
                toggleMenu();
            }
        }

        document.addEventListener('touchstart', (e) => {
            touchStartX = e.changedTouches[0].screenX;
            touchStartY = e.changedTouches[0].screenY;
        });

        document.addEventListener('touchend', (e) => {
            touchEndX = e.changedTouches[0].screenX;
            touchEndY = e.changedTouches[0].screenY;
            handleSwipe();
        });
    }
    
    // Close menu when clicking on a link (for better UX)
    const sidebarLinks = document.querySelectorAll('.sidebar-nav a');
    sidebarLinks.forEach(link => {
        link.addEventListener('click', function() {
            if (window.innerWidth <= 768) {
                sidebarContainer.classList.remove('active');
                menuToggle.innerHTML = '<i class="fas fa-arrow-right"></i>';
                menuToggle.setAttribute('aria-label', openLabel);
            }
        });
    });

    // Handle window resize
    let resizeTimer;
    window.addEventListener('resize', function() {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function() {
            if (window.innerWidth > 768) {
                // Reset menu state on larger screens
                sidebarContainer.classList.remove('active');
                menuToggle.innerHTML = '<i class="fas fa-arrow-right"></i>';
                menuToggle.setAttribute('aria-label', openLabel);
            }
        }, 250);
    });
}

document.addEventListener('DOMContentLoaded', function() {
    initializeMobileMenu();
});
