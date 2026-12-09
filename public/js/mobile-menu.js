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
        // Opening needs a deliberate swipe that starts at the left screen edge,
        // so panning charts or tables never pulls the menu open.
        const EDGE_ZONE_PX = 24;
        const OPEN_DISTANCE_PX = 90;
        const CLOSE_DISTANCE_PX = 50;
        let touchStartX = 0;
        let touchStartY = 0;

        function handleSwipe(dx, dy) {
            const isActive = sidebarContainer.classList.contains('active');
            const mostlyHorizontal = Math.abs(dx) > Math.abs(dy) * 2;
            if (!mostlyHorizontal) return;

            if (!isActive && touchStartX <= EDGE_ZONE_PX && dx > OPEN_DISTANCE_PX) {
                toggleMenu();
            } else if (isActive && dx < -CLOSE_DISTANCE_PX) {
                toggleMenu();
            }
        }

        document.addEventListener('touchstart', (e) => {
            touchStartX = e.changedTouches[0].clientX;
            touchStartY = e.changedTouches[0].clientY;
        }, { passive: true });

        document.addEventListener('touchend', (e) => {
            const t = e.changedTouches[0];
            handleSwipe(t.clientX - touchStartX, t.clientY - touchStartY);
        }, { passive: true });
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