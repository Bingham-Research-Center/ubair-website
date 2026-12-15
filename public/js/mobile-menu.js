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

    // Only the button opens the menu (issue 590): a swipe to open fired while panning a
    // chart, and a swipe from the left edge is the phone's own "back" gesture.
    const openLabel = 'Open menu';
    const closeLabel = 'Close menu';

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

    // An open menu also closes with a swipe to the left, mostly sideways and over 50 px.
    // Not on /roads, where a swipe pans the map.
    if (!isRoadsPage) {
        const CLOSE_DISTANCE_PX = 50;
        let touchStartX = 0;
        let touchStartY = 0;

        document.addEventListener('touchstart', (e) => {
            touchStartX = e.changedTouches[0].clientX;
            touchStartY = e.changedTouches[0].clientY;
        }, { passive: true });

        document.addEventListener('touchend', (e) => {
            if (!sidebarContainer.classList.contains('active')) return;
            const dx = e.changedTouches[0].clientX - touchStartX;
            const dy = e.changedTouches[0].clientY - touchStartY;
            if (dx < -CLOSE_DISTANCE_PX && Math.abs(dx) > 2 * Math.abs(dy)) {
                toggleMenu();
            }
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