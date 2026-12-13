(function ($) {

    "use strict";
	
	// ISOTOPE
	$(window).on('load', function(){
		
		// ISOTOPE PORTFOLIO WITH FILTER
		if(isExists('.p-grid-isotope')){
			var $grid = $('.p-grid-isotope').isotope({
				// set itemSelector so .grid-sizer is not used in layout
				itemSelector: '.p-item',
				percentPosition: true,
				masonry: {
					columnWidth: '.grid-sizer', 
				}
			});

			// 🔧 NEW: ensure layout after each image loads
			$grid.imagesLoaded().progress(function () {
				$grid.isotope('layout');
			});
		}
	
	});
	
	if(isExists('.venobox')){
		$('.venobox').attr('data-gall', 'gallery').venobox({
			framewidth: '50%',        // default: ''
			frameheight: '',          // default: ''
			border: '0px',            // default: '0'
			bgcolor: 'transparent' ,   // default: '#fff'
			titleattr: 'data-title',  // default: 'title'
			numeratio: false,         // default: false
			infinigall: true          // default: false
		}); 
	}
	
})(jQuery);


function isExists(elem){
	return $(elem).length > 0; 
}